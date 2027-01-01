import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "../../lib/utils"

const badgeVariants = cva(
    "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2",
    {
        variants: {
            variant: {
                default:
                    "border-brand/20 bg-brand/10 text-brand",
                secondary:
                    "border-border/70 bg-secondary text-secondary-foreground",
                destructive:
                    "border-destructive/25 bg-destructive/12 text-destructive dark:text-red-300",
                outline:
                    "border-border bg-card/80 text-foreground",
                success:
                    "border-success/25 bg-success/12 text-emerald-700 dark:text-emerald-300",
                warning:
                    "border-warning/30 bg-warning/15 text-amber-800 dark:text-amber-300",
                info:
                    "border-info/25 bg-info/12 text-blue-700 dark:text-blue-300",
            },
        },
        defaultVariants: {
            variant: "default",
        },
    }
)

export interface BadgeProps
    extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> { }

function Badge({ className, variant, ...props }: BadgeProps) {
    return (
        <div className={cn(badgeVariants({ variant }), className)} {...props} />
    )
}

export { Badge, badgeVariants }
