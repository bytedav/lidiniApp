import * as React from "react"
import { ArrowLeft, X } from "lucide-react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"

const EDGE_BUTTON_BASE_CLASS =
  "w-14 h-11 sm:h-12 bg-white/95 dark:bg-[#2a2a2a] text-slate-800 hover:text-slate-950 dark:text-neutral-200 dark:hover:text-white border-slate-200 dark:border-neutral-700 hover:bg-slate-50 dark:hover:bg-neutral-700/60 shadow-md"

type EdgeButtonProps = Omit<React.ComponentProps<typeof Button>, "variant" | "size">

export function EdgeBackButton({
  className,
  "aria-label": ariaLabel = "Volver",
  type = "button",
  children,
  ...props
}: EdgeButtonProps) {
  return (
    <Button
      type={type}
      variant="outline"
      size="icon"
      aria-label={ariaLabel}
      className={cn(
        EDGE_BUTTON_BASE_CLASS,
        "rounded-r-lg rounded-l-none border-l-0",
        className
      )}
      {...props}
    >
      {children ?? <ArrowLeft className="size-6 stroke-[2.25]" />}
    </Button>
  )
}

export function EdgeCloseButton({
  className,
  "aria-label": ariaLabel = "Cerrar",
  type = "button",
  children,
  ...props
}: EdgeButtonProps) {
  return (
    <Button
      type={type}
      variant="outline"
      size="icon"
      aria-label={ariaLabel}
      className={cn(
        EDGE_BUTTON_BASE_CLASS,
        "rounded-l-lg rounded-r-none border-r-0",
        className
      )}
      {...props}
    >
      {children ?? <X className="size-6 stroke-[2.25]" />}
    </Button>
  )
}
