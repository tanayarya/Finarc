"use client";

import * as React from "react";
import { mutate } from "swr";
import { Car, Plus, ShoppingBasket, Tag, Target, Utensils } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { BudgetDialog } from "@/components/budgets/budget-dialog";
import { BudgetEditDialog } from "@/components/budgets/budget-edit-dialog";
import { BudgetGrid, CategoryList, HealthCard, PaceCard } from "@/components/budgets/budgets-overview";
import { CategoryDialog } from "@/components/categories/category-dialog";
import { CategoryEditDialog } from "@/components/categories/category-edit-dialog";
import { useConfirm } from "@/components/confirm-provider";
import { PrivacyProvider } from "@/components/kit/money";
import { useBudgets, useCategories, type BudgetWithProgress, type Category } from "@/hooks/use-data";
import { delJson } from "@/lib/fetcher";

export default function BudgetsPage() {
  return (
    <PrivacyProvider>
      <BudgetsView />
    </PrivacyProvider>
  );
}

function BudgetsView() {
  const { data: budgets, isLoading } = useBudgets();
  const { data: cats, isLoading: catsLoading } = useCategories();
  const confirm = useConfirm();
  const [tab, setTab] = React.useState("budgets");
  const [editBudget, setEditBudget] = React.useState<BudgetWithProgress | null>(null);
  const [editCat, setEditCat] = React.useState<Category | null>(null);

  const onDelete = async (b: BudgetWithProgress) => {
    const ok = await confirm({
      title: `Delete "${b.name}" budget?`,
      description: `This removes the ${b.period.toLowerCase()} spending limit for ${b.category.name}. Existing transactions are not affected.`,
      confirmLabel: "Delete budget",
      tone: "destructive",
    });
    if (!ok) return;
    try {
      await delJson(`/api/budgets/${b.id}`);
      toast.success("Budget removed");
      mutate("/api/budgets");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to remove");
    }
  };

  const onDeleteCategory = async (c: Category) => {
    const ok = await confirm({
      title: `Delete "${c.name}" category?`,
      description: "The category will be archived. Existing transactions keep their label but new ones won't see it.",
      confirmLabel: "Delete",
      tone: "destructive",
    });
    if (!ok) return;
    try {
      await delJson(`/api/categories/${c.id}`);
      toast.success("Category removed");
      mutate((key) => typeof key === "string" && key.startsWith("/api/categories"), undefined, { revalidate: true });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to remove");
    }
  };

  const all = budgets ?? [];
  const empty = !isLoading && all.length === 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <h2 className="text-[26px] font-semibold leading-tight tracking-[-0.025em] md:text-[30px]">Budgets</h2>
          <p className="mt-1 text-sm text-muted-foreground">Set spending caps per category and track progress.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <CategoryDialog
            trigger={
              <Button variant="outline" className="gap-1.5">
                <Tag className="h-4 w-4" /> New category
              </Button>
            }
          />
          {/* The empty state carries the one primary action until a budget exists. */}
          {empty && tab === "budgets" ? null : (
            <BudgetDialog
              trigger={
                <Button className="gap-1.5">
                  <Plus className="h-4 w-4" /> New budget
                </Button>
              }
            />
          )}
        </div>
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="budgets">Budgets</TabsTrigger>
          <TabsTrigger value="categories">Categories</TabsTrigger>
        </TabsList>

        <TabsContent value="budgets" className="mt-5 space-y-5">
          {isLoading ? (
            <div className="space-y-5" aria-busy="true" aria-label="Loading budgets">
              <div className="grid gap-4 md:gap-5 xl:grid-cols-12">
                <div className="shimmer h-[440px] rounded-card xl:col-span-7" />
                <div className="shimmer h-[440px] rounded-card xl:col-span-5" />
              </div>
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {Array.from({ length: 3 }).map((_, i) => (
                  <div key={i} className="shimmer h-[230px] rounded-card" />
                ))}
              </div>
            </div>
          ) : empty ? (
            <EmptyState
              art="cards"
              icon={<Target />}
              title="No budgets yet"
              description="Create one to track your spending against allocated limits."
              hints={[
                { icon: <ShoppingBasket />, label: "Groceries" },
                { icon: <Utensils />, label: "Eating out" },
                { icon: <Car />, label: "Transport" },
              ]}
              action={
                <BudgetDialog
                  trigger={
                    <Button className="gap-1.5">
                      <Plus className="h-4 w-4" /> Create budget
                    </Button>
                  }
                />
              }
            />
          ) : (
            <>
              <div className="grid grid-cols-1 gap-4 md:gap-5 xl:grid-cols-12">
                <PaceCard budgets={all} className="xl:col-span-7" />
                <HealthCard budgets={all} className="xl:col-span-5" />
              </div>
              <BudgetGrid budgets={all} onEdit={setEditBudget} onDelete={onDelete} />
            </>
          )}
        </TabsContent>

        <TabsContent value="categories" className="mt-5">
          {catsLoading ? (
            <div className="shimmer h-[420px] rounded-card" aria-busy="true" aria-label="Loading categories" />
          ) : (
            <CategoryList
              categories={cats ?? []}
              budgets={all}
              onEdit={setEditCat}
              onDelete={onDeleteCategory}
              emptyAction={<CategoryDialog trigger={<Button>Create category</Button>} />}
            />
          )}
        </TabsContent>
      </Tabs>

      <BudgetEditDialog
        open={Boolean(editBudget)}
        onOpenChange={(o) => {
          if (!o) setEditBudget(null);
        }}
        budget={editBudget}
      />
      <CategoryEditDialog
        open={Boolean(editCat)}
        onOpenChange={(o) => {
          if (!o) setEditCat(null);
        }}
        category={editCat}
      />
    </div>
  );
}
