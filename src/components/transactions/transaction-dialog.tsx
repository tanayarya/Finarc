"use client";

import * as React from "react";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { mutate } from "swr";
import { format } from "date-fns";
import { CalendarIcon } from "lucide-react";
import { toast } from "sonner";
import { AnimatePresence, motion } from "motion/react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { StatusButton } from "@/components/ui/status-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { transactionCreateSchema } from "@/lib/validators";
import { postJson, patchJson } from "@/lib/fetcher";
import { evaluateAmountExpression } from "@/lib/amount-expression";
import { useAccounts, useCategories, type TransactionRow } from "@/hooks/use-data";
import { useFundsCheck, fundsErrorMessage } from "@/hooks/use-funds-check";
import { FieldError } from "@/components/ui/field-error";
import { useCurrency } from "@/components/currency-provider";
import { markFresh } from "@/lib/fresh-items";
import { SaveCelebration } from "./save-celebration";
import type { z } from "zod";

type FormValues = z.input<typeof transactionCreateSchema> & { taxDeductible?: boolean };

const TYPE_LABEL: Record<string, string> = {
  EXPENSE: "Expense",
  INCOME: "Income",
  TRANSFER: "Transfer",
  CREDIT_PAYMENT: "Card payment",
  LOAN_PAYMENT: "Loan payment",
};

interface SaveSummary {
  title: string;
  amount: string;
  amountClassName?: string;
  detail?: string;
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultType?: "INCOME" | "EXPENSE" | "TRANSFER" | "CREDIT_PAYMENT" | "LOAN_PAYMENT";
  defaultAccountId?: string;
  /** If provided, dialog is in edit mode */
  editTransaction?: TransactionRow | null;
}

export function TransactionDialog({
  open,
  onOpenChange,
  defaultType = "EXPENSE",
  defaultAccountId,
  editTransaction,
}: Props) {
  const { data: accounts } = useAccounts();
  const { data: expenseCats } = useCategories("EXPENSE");
  const { data: incomeCats } = useCategories("INCOME");
  const isEdit = Boolean(editTransaction);
  const { formatCurrency } = useCurrency();

  const form = useForm<FormValues>({
    resolver: zodResolver(transactionCreateSchema),
    defaultValues: getDefaults(defaultType, defaultAccountId, editTransaction),
  });

  const type = form.watch("type");
  const amountField = form.register("amount");
  const pillId = React.useId();

  // Reads the amount back as money while typing, including sums like 1200+340.
  const rawAmount = form.watch("amount");
  const amountPreview = React.useMemo(() => {
    const text = String(rawAmount ?? "").trim();
    if (!text) return null;
    const resolved = evaluateAmountExpression(text) ?? text;
    const value = Number(resolved);
    if (!Number.isFinite(value) || value <= 0) return null;
    return { value, expression: resolved !== text };
  }, [rawAmount]);

  // Money can only leave an account that holds it. An edit counts only what it adds.
  const sourceAccountId =
    type === "INCOME" ? null : type === "EXPENSE" ? form.watch("accountId") : form.watch("fromAccountId");
  const funds = useFundsCheck(
    sourceAccountId,
    (amountPreview?.value ?? 0) - (editTransaction ? Number(editTransaction.amount) : 0),
  );
  const [serverFundsError, setServerFundsError] = React.useState<string | null>(null);
  React.useEffect(() => setServerFundsError(null), [rawAmount, sourceAccountId]);
  const amountError = (form.formState.errors.amount?.message as string | undefined) ?? funds.error ?? serverFundsError;

  const resolveAmountExpression = React.useCallback(
    (event: React.FocusEvent<HTMLInputElement>) => {
      amountField.onBlur(event);
      const amount = evaluateAmountExpression(event.target.value);
      if (amount !== null) {
        form.setValue("amount", amount, { shouldDirty: true, shouldValidate: true });
      }
    },
    [amountField, form]
  );

  // After a save the button turns into a check for a beat, then the dialog closes.
  const [saved, setSaved] = React.useState(false);
  const [summary, setSummary] = React.useState<SaveSummary | null>(null);
  const closeTimer = React.useRef<number | null>(null);
  React.useEffect(() => () => {
    if (closeTimer.current) window.clearTimeout(closeTimer.current);
  }, []);

  React.useEffect(() => {
    if (open) {
      setSaved(false);
      setSummary(null);
      form.reset(getDefaults(defaultType, defaultAccountId, editTransaction));
    }
  }, [open, defaultType, defaultAccountId, editTransaction, form]);

  const describeSave = (values: FormValues): SaveSummary => {
    const amount = Number(values.amount);
    const kind = values.type ?? "EXPENSE";
    const sign = kind === "EXPENSE" ? "−" : kind === "INCOME" ? "+" : "";
    const categories = kind === "INCOME" ? incomeCats : expenseCats;
    const category = values.categoryId ? categories?.find((c) => c.id === values.categoryId)?.name : undefined;
    const nameOf = (id?: string | null) => (id ? accounts?.find((a) => a.id === id)?.name : undefined);
    const from = nameOf(values.accountId ?? values.fromAccountId);
    const to = nameOf(values.toAccountId);
    const route = from && to ? `${from} → ${to}` : from ?? to;
    const when = values.occurredAt ? format(new Date(values.occurredAt as Date), "d MMM") : undefined;
    return {
      title: isEdit ? "Transaction updated" : `${TYPE_LABEL[kind] ?? "Transaction"} recorded`,
      amount: Number.isFinite(amount) ? `${sign}${formatCurrency(amount)}` : String(values.amount),
      amountClassName: kind === "EXPENSE" ? "text-negative" : kind === "INCOME" ? "text-positive" : undefined,
      detail: [category, route, when].filter(Boolean).join(" · ") || undefined,
    };
  };

  const onSubmit = form.handleSubmit(async (values) => {
    if (funds.error) {
      form.setFocus("amount");
      return;
    }
    try {
      if (isEdit && editTransaction) {
        await patchJson(`/api/transactions/${editTransaction.id}`, {
          amount: values.amount,
          occurredAt: values.occurredAt,
          description: values.description,
          notes: values.notes,
          categoryId: values.categoryId,
          taxDeductible: values.taxDeductible ?? false,
        });
        markFresh(editTransaction.id);
        const done = describeSave(values);
        setSummary(done);
        toast.success("Transaction updated", { description: [done.amount, done.detail].filter(Boolean).join(" · ") });
      } else {
        const created = await postJson<{ id?: string } | null>("/api/transactions", values);
        markFresh(created?.id);
        const done = describeSave(values);
        setSummary(done);
        toast.success("Transaction recorded", { description: [done.amount, done.detail].filter(Boolean).join(" · ") });
      }
      setSaved(true);
      // Long enough for the check and the amount to land before the dialog closes.
      closeTimer.current = window.setTimeout(() => onOpenChange(false), 1000);
      mutate(
        (key) =>
          typeof key === "string" &&
          (key.startsWith("/api/transactions") ||
            key.startsWith("/api/accounts") ||
            key.startsWith("/api/budgets") ||
            key.startsWith("/api/dashboard") ||
            key.startsWith("/api/commitments")),
        undefined,
        { revalidate: true }
      );
    } catch (e) {
      const message = fundsErrorMessage(e);
      if (message) setServerFundsError(message);
      else toast.error(e instanceof Error ? e.message : "Failed to save transaction");
    }
  });

  const assetAccounts = (accounts ?? []).filter((a) =>
    ["SAVINGS", "CASH"].includes(a.type)
  );
  const expenseAccounts = (accounts ?? []).filter((a) =>
    ["SAVINGS", "CASH", "CREDIT"].includes(a.type)
  );
  const incomeAccounts = (accounts ?? []).filter((a) => a.type !== "LOAN");
  const transferAccounts = (accounts ?? []).filter((a) => a.type !== "LOAN");
  const creditAccounts = (accounts ?? []).filter((a) => a.type === "CREDIT");
  const loanAccounts = (accounts ?? []).filter((a) => a.type === "LOAN");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[480px]">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Edit transaction" : "New transaction"}</DialogTitle>
          <DialogDescription>
            {isEdit
              ? "Update the amount, date, description, or category."
              : "Record income, expenses, transfers, or credit and loan payments."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={onSubmit} className="space-y-4">
          {!isEdit && (
            <Controller
              name="type"
              control={form.control}
              render={({ field }) => (
                <Tabs value={field.value} onValueChange={(v) => field.onChange(v)}>
                  <TabsList className="grid w-full grid-cols-5">
                    {(
                      [
                        ["EXPENSE", "Expense"],
                        ["INCOME", "Income"],
                        ["TRANSFER", "Transfer"],
                        ["CREDIT_PAYMENT", "Credit"],
                        ["LOAN_PAYMENT", "Loan"],
                      ] as const
                    ).map(([value, label]) => {
                      const active = field.value === value;
                      return (
                        <TabsTrigger
                          key={value}
                          value={value}
                          className="relative min-w-0 px-1 data-[state=active]:bg-transparent sm:px-2"
                        >
                          {active ? (
                            <motion.span
                              layoutId={`tx-type-${pillId}`}
                              transition={{ type: "spring", stiffness: 500, damping: 36 }}
                              className="absolute inset-0 rounded-full bg-foreground"
                            />
                          ) : null}
                          <span className={cn("relative transition-colors", active && "text-background")}>{label}</span>
                        </TabsTrigger>
                      );
                    })}
                  </TabsList>
                </Tabs>
              )}
            />
          )}

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="amount">Amount</Label>
              <Input
                id="amount"
                inputMode="decimal"
                placeholder="0.00"
                aria-invalid={amountError ? true : undefined}
                aria-describedby={amountError ? "amount-error" : undefined}
                {...amountField}
                onBlur={resolveAmountExpression}
              />
              {amountError ? (
                <FieldError id="amount-error">{amountError}</FieldError>
              ) : (
                <AnimatePresence initial={false}>
                  {amountPreview ? (
                    <motion.p
                      key="preview"
                      initial={{ opacity: 0, y: -4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.16 }}
                      className="tabular truncate text-xs text-muted-foreground"
                    >
                      {amountPreview.expression ? "= " : ""}
                      {formatCurrency(amountPreview.value)}
                    </motion.p>
                  ) : null}
                </AnimatePresence>
              )}
            </div>
            <div className="space-y-1.5">
              <Label>Date</Label>
              <Controller
                control={form.control}
                name="occurredAt"
                render={({ field }) => (
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button
                        type="button"
                        variant="outline"
                        className={cn(
                          "w-full justify-start text-left font-normal",
                          !field.value && "text-muted-foreground"
                        )}
                      >
                        <CalendarIcon className="mr-2 h-4 w-4" />
                        {field.value ? format(new Date(field.value), "PP") : "Select date"}
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent align="start" className="w-auto p-0">
                      <Calendar
                        mode="single"
                        selected={field.value ? new Date(field.value) : undefined}
                        onSelect={(d) => field.onChange(d ?? new Date())}
                      />
                    </PopoverContent>
                  </Popover>
                )}
              />
            </div>
          </div>

          {!isEdit && type === "EXPENSE" && (
            <>
              <div className="space-y-1.5">
                <Label>Account</Label>
                <Controller
                  control={form.control}
                  name="accountId"
                  render={({ field }) => (
                    <Select value={field.value ?? ""} onValueChange={(v) => field.onChange(v || null)}>
                      <SelectTrigger><SelectValue placeholder="Select account" /></SelectTrigger>
                      <SelectContent>
                        {expenseAccounts.map((a) => (
                          <SelectItem key={a.id} value={a.id}>{a.name} <span className="ml-2 text-xs text-muted-foreground">{a.type}</span></SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Category</Label>
                <Controller
                  control={form.control}
                  name="categoryId"
                  render={({ field }) => (
                    <Select value={field.value ?? ""} onValueChange={(v) => field.onChange(v || null)}>
                      <SelectTrigger><SelectValue placeholder="Choose category" /></SelectTrigger>
                      <SelectContent>
                        {(expenseCats ?? []).map((c) => (<SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>))}
                      </SelectContent>
                    </Select>
                  )}
                />
              </div>
            </>
          )}

          {!isEdit && type === "INCOME" && (
            <>
              <div className="space-y-1.5">
                <Label>Account</Label>
                <Controller control={form.control} name="accountId" render={({ field }) => (
                  <Select value={field.value ?? ""} onValueChange={(v) => field.onChange(v || null)}>
                    <SelectTrigger><SelectValue placeholder="Select account" /></SelectTrigger>
                    <SelectContent>{incomeAccounts.map((a) => (<SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>))}</SelectContent>
                  </Select>
                )} />
              </div>
              <div className="space-y-1.5">
                <Label>Source (optional)</Label>
                <Controller control={form.control} name="categoryId" render={({ field }) => (
                  <Select value={field.value ?? ""} onValueChange={(v) => field.onChange(v || null)}>
                    <SelectTrigger><SelectValue placeholder="Choose source" /></SelectTrigger>
                    <SelectContent>{(incomeCats ?? []).map((c) => (<SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>))}</SelectContent>
                  </Select>
                )} />
              </div>
            </>
          )}

          {!isEdit && type === "TRANSFER" && (
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>From</Label>
                <Controller control={form.control} name="fromAccountId" render={({ field }) => (
                  <Select value={field.value ?? ""} onValueChange={(v) => field.onChange(v || null)}>
                    <SelectTrigger><SelectValue placeholder="Source" /></SelectTrigger>
                    <SelectContent>{transferAccounts.filter((a) => a.type !== "CREDIT").map((a) => (<SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>))}</SelectContent>
                  </Select>
                )} />
              </div>
              <div className="space-y-1.5">
                <Label>To</Label>
                <Controller control={form.control} name="toAccountId" render={({ field }) => (
                  <Select value={field.value ?? ""} onValueChange={(v) => field.onChange(v || null)}>
                    <SelectTrigger><SelectValue placeholder="Destination" /></SelectTrigger>
                    <SelectContent>{transferAccounts.filter((a) => a.type !== "CREDIT").map((a) => (<SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>))}</SelectContent>
                  </Select>
                )} />
              </div>
            </div>
          )}

          {!isEdit && type === "CREDIT_PAYMENT" && (
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>From (asset)</Label>
                <Controller control={form.control} name="fromAccountId" render={({ field }) => (
                  <Select value={field.value ?? ""} onValueChange={(v) => field.onChange(v || null)}>
                    <SelectTrigger><SelectValue placeholder="Source" /></SelectTrigger>
                    <SelectContent>{assetAccounts.map((a) => (<SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>))}</SelectContent>
                  </Select>
                )} />
              </div>
              <div className="space-y-1.5">
                <Label>Credit account</Label>
                <Controller control={form.control} name="toAccountId" render={({ field }) => (
                  <Select value={field.value ?? ""} onValueChange={(v) => field.onChange(v || null)}>
                    <SelectTrigger><SelectValue placeholder="Credit card" /></SelectTrigger>
                    <SelectContent>{creditAccounts.map((a) => (<SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>))}</SelectContent>
                  </Select>
                )} />
              </div>
            </div>
          )}

          {!isEdit && type === "LOAN_PAYMENT" && (
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>From (asset)</Label>
                <Controller control={form.control} name="fromAccountId" render={({ field }) => (
                  <Select value={field.value ?? ""} onValueChange={(v) => field.onChange(v || null)}>
                    <SelectTrigger><SelectValue placeholder="Source" /></SelectTrigger>
                    <SelectContent>{assetAccounts.map((a) => (<SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>))}</SelectContent>
                  </Select>
                )} />
              </div>
              <div className="space-y-1.5">
                <Label>Loan account</Label>
                <Controller control={form.control} name="toAccountId" render={({ field }) => (
                  <Select value={field.value ?? ""} onValueChange={(v) => field.onChange(v || null)}>
                    <SelectTrigger><SelectValue placeholder="Loan" /></SelectTrigger>
                    <SelectContent>{loanAccounts.map((a) => (<SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>))}</SelectContent>
                  </Select>
                )} />
              </div>
            </div>
          )}

          {/* Category selector in edit mode */}
          {isEdit && (
            <div className="space-y-1.5">
              <Label>Category</Label>
              <Controller control={form.control} name="categoryId" render={({ field }) => (
                <Select value={field.value ?? ""} onValueChange={(v) => field.onChange(v || null)}>
                  <SelectTrigger><SelectValue placeholder="Choose category" /></SelectTrigger>
                  <SelectContent>
                    {[...(expenseCats ?? []), ...(incomeCats ?? [])].map((c) => (
                      <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )} />
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="description">Description</Label>
            <Input id="description" placeholder="What is this for?" {...form.register("description")} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="notes">Notes (optional)</Label>
            <Textarea id="notes" rows={2} {...form.register("notes")} />
          </div>

          {(type === "EXPENSE" || type === "INCOME" || isEdit) && (
            <div className="flex items-center gap-2">
              <Controller
                control={form.control}
                name="taxDeductible"
                render={({ field }) => (
                  <Checkbox
                    id="taxDeductible"
                    checked={field.value ?? false}
                    onCheckedChange={field.onChange}
                  />
                )}
              />
              <Label htmlFor="taxDeductible" className="text-sm font-normal cursor-pointer">
                Mark as tax deductible
              </Label>
            </div>
          )}

          <DialogFooter className="gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
            <StatusButton
              type="submit"
              status={form.formState.isSubmitting ? "pending" : saved ? "success" : "idle"}
              pendingLabel="Saving..."
              successLabel={isEdit ? "Updated" : "Saved"}
            >
              {isEdit ? "Update" : "Save transaction"}
            </StatusButton>
          </DialogFooter>
        </form>
        <SaveCelebration
          show={saved && summary != null}
          title={summary?.title ?? ""}
          amount={summary?.amount ?? ""}
          amountClassName={summary?.amountClassName}
          detail={summary?.detail}
        />
      </DialogContent>
    </Dialog>
  );
}

function getDefaults(
  defaultType: string,
  defaultAccountId?: string,
  edit?: TransactionRow | null
): FormValues {
  if (edit) {
    return {
      type: edit.type,
      amount: edit.amount,
      occurredAt: new Date(edit.occurredAt),
      description: edit.description ?? "",
      notes: "",
      accountId: edit.account?.id ?? null,
      fromAccountId: edit.fromAccount?.id ?? null,
      toAccountId: edit.toAccount?.id ?? null,
      categoryId: edit.category?.id ?? null,
      taxDeductible: edit.taxDeductible ?? false,
    };
  }
  return {
    type: defaultType as FormValues["type"],
    amount: "",
    occurredAt: new Date(),
    description: "",
    notes: "",
    accountId: defaultAccountId ?? null,
    fromAccountId: null,
    toAccountId: null,
    categoryId: null,
    taxDeductible: false,
  };
}
