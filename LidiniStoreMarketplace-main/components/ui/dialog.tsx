import * as React from "react"
import { cn } from "cn"
import { Dialog as DialogPrimitive } from "radix-ui"
import { AnimatePresence, motion } from "motion/react"

import { Button } from "@/components/ui/button"
import { EdgeCloseButton } from "@/components/ui/edge-nav-button"
import { useLenisModalLock } from "@/lib/use-lenis-lock"

const DialogOpenContext = React.createContext<boolean>(false)

const DIALOG_SPRING_TRANSITION = {
  type: "spring" as const,
  damping: 25,
  stiffness: 300,
}

function Dialog({
  open,
  defaultOpen = false,
  onOpenChange,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Root>) {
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
    <DialogOpenContext.Provider value={isOpen}>
      <DialogPrimitive.Root
        data-slot="dialog"
        open={isOpen}
        onOpenChange={handleOpenChange}
        {...props}
      />
    </DialogOpenContext.Provider>
  )
}

function DialogTrigger({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Trigger>) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />
}

function DialogPortal({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Portal>) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />
}

function DialogClose({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Close>) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />
}

function DialogOverlay({
  className,
  style,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Overlay>) {
  const isOpen = React.useContext(DialogOpenContext)
  return (
    <DialogPrimitive.Overlay
      asChild
      forceMount
      style={{ pointerEvents: isOpen ? "auto" : "none", ...style }}
      {...props}
    >
      <motion.div
        data-slot="dialog-overlay"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0, transition: { duration: 0.14, ease: "easeOut" } }}
        transition={DIALOG_SPRING_TRANSITION}
        className={cn(
          "fixed inset-0 isolate z-50 bg-black/10 supports-backdrop-filter:backdrop-blur-xs",
          !isOpen && "pointer-events-none",
          className
        )}
      />
    </DialogPrimitive.Overlay>
  )
}

function DialogMotionContent({
  className,
  children,
  showCloseButton = true,
  style,
  ref,
  ...props
}: Omit<React.ComponentProps<typeof motion.div>, "children" | "style"> & {
  children?: React.ReactNode
  style?: React.CSSProperties
  showCloseButton?: boolean
}) {
  const isOpen = React.useContext(DialogOpenContext)

  return (
    <motion.div
      ref={ref}
      data-slot="dialog-content"
      data-lenis-prevent=""
      initial={{ opacity: 0, scale: 0.95, y: 16 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{
        opacity: 0,
        scale: 0.95,
        y: 16,
        transition: { duration: 0.16, ease: "easeIn" },
      }}
      transition={DIALOG_SPRING_TRANSITION}
      className={cn(
        "pointer-events-auto relative grid w-full max-w-[calc(100%-2rem)] gap-4 overflow-hidden rounded-xl bg-popover p-4 text-sm text-popover-foreground ring-1 ring-foreground/10 outline-none will-change-transform data-[state=closed]:pointer-events-none sm:max-w-sm",
        !isOpen && "pointer-events-none",
        className
      )}
      {...props}
      style={{ ...style, pointerEvents: isOpen ? "auto" : "none" }}
    >
      {children}
      {showCloseButton && (
        <DialogPrimitive.Close data-slot="dialog-close" asChild>
          <EdgeCloseButton className="absolute top-3 right-0 z-20" />
        </DialogPrimitive.Close>
      )}
    </motion.div>
  )
}

function DialogContent({
  className,
  children,
  showCloseButton = true,
  style,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content> & {
  showCloseButton?: boolean
}) {
  const isOpen = React.useContext(DialogOpenContext)

  return (
    <DialogPortal forceMount>
      <div className="contents">
        <AnimatePresence>
          {isOpen && <DialogOverlay key="dialog-overlay" />}
          {isOpen && (
            <div
              key="dialog-positioner"
              className="fixed inset-0 z-50 flex items-center justify-center p-4 pointer-events-none"
            >
              <DialogPrimitive.Content asChild forceMount {...props}>
                <DialogMotionContent
                  showCloseButton={showCloseButton}
                  style={style}
                  className={className}
                >
                  {children}
                </DialogMotionContent>
              </DialogPrimitive.Content>
            </div>
          )}
        </AnimatePresence>
      </div>
    </DialogPortal>
  )
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-header"
      className={cn("flex flex-col gap-2", className)}
      {...props}
    />
  )
}

function DialogFooter({
  className,
  showCloseButton = false,
  children,
  ...props
}: React.ComponentProps<"div"> & {
  showCloseButton?: boolean
}) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn(
        "-mx-4 -mb-4 flex flex-col-reverse gap-2 rounded-b-xl border-t bg-muted/50 p-4 sm:flex-row sm:justify-end",
        className
      )}
      {...props}
    >
      {children}
      {showCloseButton && (
        <DialogPrimitive.Close asChild>
          <Button variant="outline">Close</Button>
        </DialogPrimitive.Close>
      )}
    </div>
  )
}

function DialogTitle({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn(
        "font-heading text-base leading-none font-medium",
        className
      )}
      {...props}
    />
  )
}

function DialogDescription({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn(
        "text-sm text-muted-foreground *:[a]:underline *:[a]:underline-offset-3 *:[a]:hover:text-foreground",
        className
      )}
      {...props}
    />
  )
}

export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
}
