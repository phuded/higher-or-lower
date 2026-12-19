import React from "react";
import {cva} from "class-variance-authority";
import {cn} from "../lib/utils";

const buttonVariants = cva(
  "inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl text-sm font-semibold whitespace-nowrap transition-all select-none active:scale-[0.97] disabled:pointer-events-none disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/70 focus-visible:ring-offset-2 focus-visible:ring-offset-felt-900",
  {
    variants: {
      variant: {
        default: "bg-linear-to-b from-amber-300 to-gold text-felt-950 shadow-lg shadow-gold/20 hover:brightness-110",
        secondary: "border border-white/10 bg-white/8 text-emerald-50 hover:bg-white/14",
        destructive: "border border-rose-400/20 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25",
        ghost: "text-emerald-100/70 hover:bg-white/10 hover:text-white"
      },
      size: {
        default: "h-11 px-4",
        sm: "h-9 px-3 text-xs",
        lg: "h-13 px-6 text-base",
        icon: "size-10"
      }
    },
    defaultVariants: {
      variant: "default",
      size: "default"
    }
  }
);

export function Button({className, variant, size, ...props}) {
  return <button className={cn(buttonVariants({variant, size}), className)} {...props} />;
}
