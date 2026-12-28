import { cn } from "@/lib/utils";

const ART = {
  full: { file: "logo", width: 265, height: 42 },
  /** The arcs on their own, for the collapsed sidebar. */
  mark: { file: "mark", width: 112, height: 41 },
};

/**
 * The Finarc logo: black on light, white on dark. `inverted` is for surfaces
 * that run opposite to the theme, such as the desktop sidebar. Size it by height.
 */
export function Logo({
  variant = "full",
  inverted = false,
  className,
}: {
  variant?: keyof typeof ART;
  inverted?: boolean;
  className?: string;
}) {
  const { file, width, height } = ART[variant];
  return (
    <>
      <img
        src={`/${file}-${inverted ? "white" : "black"}.svg`}
        alt="Finarc"
        width={width}
        height={height}
        className={cn("w-auto max-w-none dark:hidden", className)}
      />
      <img
        src={`/${file}-${inverted ? "black" : "white"}.svg`}
        alt="Finarc"
        width={width}
        height={height}
        className={cn("hidden w-auto max-w-none dark:block", className)}
      />
    </>
  );
}
