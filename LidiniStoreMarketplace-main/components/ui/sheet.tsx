"use client"

import * as React from "react"
import { cn } from "cn"
import { Dialog as SheetPrimitive } from "radix-ui"
import { AnimatePresence, motion } from "motion/react"

import { EdgeCloseButton } from "@/components/ui/edge-nav-button"
import { useLenisModalLock } from "@/lib/use-lenis-lock"

const SheetOpenContext = React.createContext<boolean>(false)

const SHEET_SPRING_TRANSITION = {
  type: "spring" as const,
  damping: 25,
  stiffness: 300,
}

function Sheet({
  open,
  defaultOpen = false,
  onOpenChange,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Root>) {
  const [uncontrolledOpen, setUncontrolledOpen] = React.useState(defaultOpen)
  const isControlled = open !== undefined
  const isOpen = isControlled ? open : uncontrolledOpen

  useLenisModalLock(isOpen)

  const handleOpenChange = React.useCallback(
    (nextOpen: boolean) => {
      if (!isControlled) {
        setUncontrolledOpen(nextOpen)
      }
      onOpenChange?.(nextOpen)
    },
    [isControlled, onOpenChange]
  )

  return (
    <SheetOpenContext.Provider value={isOpen}>
      <SheetPrimitive.Root
        data-slot="sheet"
        open={isOpen}
        onOpenChange={handleOpenChange}
        {...props}
      />
    </SheetOpenContext.Provider>
  )
}

function SheetTrigger({
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Trigger>) {
  return <SheetPrimitive.Trigger data-slot="sheet-trigger" {...props} />
}

function SheetClose({
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Close>) {
  return <SheetPrimitive.Close data-slot="sheet-close" {...props} />
}

function SheetPortal({
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Portal>) {
  return <SheetPrimitive.Portal data-slot="sheet-portal" {...props} />
}

function SheetOverlay({
  className,
  style,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Overlay>) {
  const isOpen = React.useContext(SheetOpenContext)
  return (
    <SheetPrimitive.Overlay
      asChild
      forceMount
      style={{ pointerEvents: isOpen ? "auto" : "none", ...style }}
      {...props}
    >
      <motion.div
        data-slot="sheet-overlay"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0, transition: { duration: 0.14, ease: "easeOut" } }}
        transition={SHEET_SPRING_TRANSITION}
        className={cn(
          "fixed inset-0 z-50 bg-black/45 dark:bg-black/60",
          !isOpen && "pointer-events-none",
          className
        )}
      />
    </SheetPrimitive.Overlay>
  )
}

function getSheetMotionOffsets(side: "top" | "right" | "bottom" | "left") {
  switch (side) {
    case "bottom":
      return { y: 24, scale: 0.98 }
    case "top":
      return { y: -24, scale: 0.98 }
    case "left":
    case "right":
    default:
      return { y: 14, scale: 0.97 }
  }
}

function SheetMotionContent({
  className,
  children,
  side = "right",
  showCloseButton = true,
  style,
  ref,
  ...props
}: Omit<React.ComponentProps<typeof motion.div>, "children" | "style"> & {
  children?: React.ReactNode
  style?: React.CSSProperties
  side?: "top" | "right" | "bottom" | "left"
  showCloseButton?: boolean
}) {
  const isOpen = React.useContext(SheetOpenContext)
  const { y: initialY, scale: initialScale } = getSheetMotionOffsets(side)

  return (
    <motion.div
      ref={ref}
      data-slot="sheet-content"
      data-side={side}
      data-lenis-prevent=""
      initial={{ opacity: 0, scale: initialScale, y: initialY }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{
        opacity: 0,
        scale: initialScale,
        y: initialY,
        transition: { duration: 0.16, ease: "easeIn" },
      }}
      transition={SHEET_SPRING_TRANSITION}
      className={cn(
        "fixed z-50 flex flex-col gap-4 bg-popover bg-clip-padding text-sm text-popover-foreground shadow-lg will-change-transform data-[state=closed]:pointer-events-none data-[side=bottom]:inset-x-0 data-[side=bottom]:bottom-0 data-[side=bottom]:h-auto data-[side=bottom]:border-t data-[side=left]:inset-y-0 data-[side=left]:left-0 data-[side=left]:h-full data-[side=left]:border-r data-[side=right]:inset-y-0 data-[side=right]:right-0 data-[side=right]:h-full data-[side=right]:border-l data-[side=top]:inset-x-0 data-[side=top]:top-0 data-[side=top]:h-auto data-[side=top]:border-b",
        (side === "left" || side === "right") && "w-full sm:max-w-sm",
        !isOpen && "pointer-events-none",
        className
      )}
      {...props}
      style={{ ...style, pointerEvents: isOpen ? "auto" : "none" }}
    >
      {children}
      {showCloseButton && (
        <SheetPrimitive.Close data-slot="sheet-close" asChild>
          <EdgeCloseButton className="absolute top-3 right-0 z-20" />
        </SheetPrimitive.Close>
      )}
    </motion.div>
  )
}

function SheetContent({
  className,
  children,
  side = "right",
  showCloseButton = true,
  style,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Content> & {
  side?: "top" | "right" | "bottom" | "left"
  showCloseButton?: boolean
}) {
  const isOpen = React.useContext(SheetOpenContext)

  return (
    <SheetPortal forceMount>
      <div className="contents">
        <AnimatePresence>
          {isOpen && <SheetOverlay key="sheet-overlay" />}
          {isOpen && (
            <SheetPrimitive.Content
              key="sheet-content"
              asChild
              forceMount
              {...props}
            >
              <SheetMotionContent
                side={side}
                showCloseButton={showCloseButton}
                style={style}
                className={className}
              >
                {children}
              </SheetMotionContent>
            </SheetPrimitive.Content>
          )}
        </AnimatePresence>
      </div>
    </SheetPortal>
  )
}

function SheetHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sheet-header"
      className={cn("flex flex-col gap-0.5 p-4", className)}
      {...props}
    />
  )
}

function SheetFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sheet-footer"
      className={cn("mt-auto flex flex-col gap-2 p-4", className)}
      {...props}
    />
  )
}

function SheetTitle({
  className,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Title>) {
  return (
    <SheetPrimitive.Title
      data-slot="sheet-title"
      className={cn(
        "font-heading text-base font-medium text-foreground",
        className
      )}
      {...props}
    />
  )
}

function SheetDescription({
  className,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Description>) {
  return (
    <SheetPrimitive.Description
      data-slot="sheet-description"
      className={cn("text-sm text-muted-foreground", className)}
      {...props}
    />
  )
}

export {
  Sheet,
  SheetTrigger,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetFooter,
  SheetTitle,
  SheetDescription,
}
