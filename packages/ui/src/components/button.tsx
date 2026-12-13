import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "../lib/cn";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-1.5 whitespace-nowrap font-medium transition-colors motion-safe:transition motion-safe:active:scale-95 outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 disabled:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground shadow-sm hover:brightness-105",
        soft: "bg-soft text-accent-foreground hover:brightness-[0.98]",
        outline: "border border-border bg-transparent hover:bg-muted text-foreground",
        ghost: "bg-transparent text-muted-foreground hover:bg-muted hover:text-foreground",
        destructive: "bg-destructive text-white shadow-sm hover:brightness-105",
      },
      size: {
        sm: "h-8 rounded-sm px-3 text-code",
        md: "h-9 rounded-md px-4 text-sm",
        lg: "h-11 rounded-lg px-6 text-base",
        pill: "h-9 rounded-pill px-4 text-sm",
        icon: "size-9 rounded-md",
      },
    },
    defaultVariants: { variant: "default", size: "md" },
  },
);

export type ButtonProps = ButtonPrimitive.Props & VariantProps<typeof buttonVariants>;

export function Button({ className, variant, size, ...props }: ButtonProps) {
  const classes = buttonVariants({ variant, size });
  return (
    <ButtonPrimitive
      data-slot="button"
      className={
        typeof className === "function"
          ? (state) => cn(classes, className(state))
          : cn(classes, className)
      }
      {...props}
    />
  );
}

export { buttonVariants };
