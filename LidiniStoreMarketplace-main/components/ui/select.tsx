"use client"

import * as React from "react"
import { cn } from "cn"
import { Select as SelectPrimitive } from "radix-ui"
import { ChevronDownIcon, CheckIcon, ChevronUpIcon } from "lucide-react"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { ScrollArea } from "@/components/ui/scroll-area"

type MobileSelectEntry =
  | { kind: "item"; value: string; label: React.ReactNode; disabled?: boolean }
  | { kind: "label"; label: React.ReactNode }
  | { kind: "separator" }

interface SelectMobileContextValue {
  isDesktop: boolean
  open: boolean
  setOpen: (open: boolean) => void
  value: string
  onSelectValue: (val: string) => void
  disabled: boolean
  entries: MobileSelectEntry[]
  selectedLabel: React.ReactNode | null
  placeholderFallback: React.ReactNode | null
}

const SelectMobileContext = React.createContext<SelectMobileContextValue | null>(null)

function useIsDesktop(): boolean {
  const [isDesktop, setIsDesktop] = React.useState<boolean>(() =>
    typeof window !== "undefined" ? window.matchMedia("(min-width: 640px)").matches : true
  )

  React.useEffect(() => {
    const mq = window.matchMedia("(min-width: 640px)")
    const onChange = (e: MediaQueryListEvent) => setIsDesktop(e.matches)
    setIsDesktop(mq.matches)
    mq.addEventListener("change", onChange)
    return () => mq.removeEventListener("change", onChange)
  }, [])

  return isDesktop
}

function collectSelectMeta(node: React.ReactNode, entries: MobileSelectEntry[], state: { placeholder: React.ReactNode | null }) {
  React.Children.forEach(node, (child) => {
    if (!React.isValidElement(child)) return
    const childType = child.type as any
    const props = child.props as Record<string, any>

    if (childType === SelectValue && props?.placeholder !== undefined && state.placeholder === null) {
      state.placeholder = props.placeholder
    }

    if (childType === SelectItem && props?.value !== undefined) {
      entries.push({
        kind: "item",
        value: String(props.value),
        label: props.children,
        disabled: Boolean(props.disabled),
      })
      return
    }

    if (childType === SelectLabel) {
      entries.push({ kind: "label", label: props?.children })
      return
    }

    if (childType === SelectSeparator) {
      entries.push({ kind: "separator" })
      return
    }

    if (props?.children) {
      collectSelectMeta(props.children, entries, state)
    }
  })
}

function Select({
  value,
  defaultValue,
  onValueChange,
  open,
  defaultOpen,
  onOpenChange,
  disabled,
  children,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Root>) {
  const isDesktop = useIsDesktop()
  const [internalOpen, setInternalOpen] = React.useState<boolean>(Boolean(defaultOpen))
  const [internalValue, setInternalValue] = React.useState<string>(defaultValue ?? "")

  const resolvedOpen = open !== undefined ? open : internalOpen
  const setResolvedOpen = React.useCallback(
    (next: boolean) => {
      if (open === undefined) {
        setInternalOpen(next)
      }
      onOpenChange?.(next)
    },
    [open, onOpenChange]
  )

  const resolvedValue = value !== undefined ? value : internalValue
  const handleSelectValue = React.useCallback(
    (nextVal: string) => {
      if (value === undefined) {
        setInternalValue(nextVal)
      }
      onValueChange?.(nextVal)
    },
    [value, onValueChange]
  )

  const { entries, placeholderFallback, selectedLabel } = React.useMemo(() => {
    const collected: MobileSelectEntry[] = []
    const metaState: { placeholder: React.ReactNode | null } = { placeholder: null }
    collectSelectMeta(children, collected, metaState)
    const matched = collected.find(
      (entry): entry is Extract<MobileSelectEntry, { kind: "item" }> =>
        entry.kind === "item" && entry.value === resolvedValue
    )
    return {
      entries: collected,
      placeholderFallback: metaState.placeholder,
      selectedLabel: matched ? matched.label : null,
    }
  }, [children, resolvedValue])

  const ctxValue = React.useMemo<SelectMobileContextValue>(
    () => ({
      isDesktop,
      open: resolvedOpen,
      setOpen: setResolvedOpen,
      value: resolvedValue,
      onSelectValue: handleSelectValue,
      disabled: Boolean(disabled),
      entries,
      selectedLabel,
      placeholderFallback,
    }),
    [
      isDesktop,
      resolvedOpen,
      setResolvedOpen,
      resolvedValue,
      handleSelectValue,
      disabled,
      entries,
      selectedLabel,
      placeholderFallback,
    ]
  )

  return (
    <SelectMobileContext.Provider value={ctxValue}>
      {isDesktop ? (
        <SelectPrimitive.Root
          data-slot="select"
          value={value}
          defaultValue={defaultValue}
          onValueChange={onValueChange}
          open={open}
          defaultOpen={defaultOpen}
          onOpenChange={onOpenChange}
          disabled={disabled}
          {...props}
        >
          {children}
        </SelectPrimitive.Root>
      ) : (
        children
      )}
    </SelectMobileContext.Provider>
  )
}

function SelectGroup({
  className,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Group>) {
  return (
    <SelectPrimitive.Group
      data-slot="select-group"
      className={cn("scroll-my-1 p-1", className)}
      {...props}
    />
  )
}

function SelectValue({
  placeholder,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Value>) {
  const ctx = React.useContext(SelectMobileContext)
  if (ctx && !ctx.isDesktop) {
    if (ctx.selectedLabel !== null && ctx.selectedLabel !== undefined) {
      return <span data-slot="select-value">{ctx.selectedLabel}</span>
    }
    return (
      <span data-slot="select-value" className="text-muted-foreground">
        {placeholder}
      </span>
    )
  }

  return <SelectPrimitive.Value data-slot="select-value" placeholder={placeholder} {...props} />
}

const triggerBaseClasses =
  "flex w-fit items-center justify-between gap-1.5 rounded-lg border border-input bg-transparent py-2 pr-2 pl-2.5 text-sm whitespace-nowrap transition-colors outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 data-placeholder:text-muted-foreground data-[size=default]:h-8 data-[size=sm]:h-7 data-[size=sm]:rounded-[min(var(--radius-md),10px)] *:data-[slot=select-value]:line-clamp-1 *:data-[slot=select-value]:flex *:data-[slot=select-value]:items-center *:data-[slot=select-value]:gap-1.5 dark:bg-input/30 dark:hover:bg-input/50 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4"

function SelectTrigger({
  className,
  size = "default",
  children,
  disabled,
  onClick,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Trigger> & {
  size?: "sm" | "default"
}) {
  const ctx = React.useContext(SelectMobileContext)
  if (ctx && !ctx.isDesktop) {
    const isDisabled = Boolean(disabled || ctx.disabled)
    const hasSelection = ctx.selectedLabel !== null && ctx.selectedLabel !== undefined
    return (
      <button
        type="button"
        role="combobox"
        aria-expanded={ctx.open}
        data-slot="select-trigger"
        data-size={size}
        data-placeholder={!hasSelection ? "" : undefined}
        disabled={isDisabled}
        onClick={(e) => {
          onClick?.(e as any)
          if (!e.defaultPrevented && !isDisabled) {
            ctx.setOpen(true)
          }
        }}
        className={cn(triggerBaseClasses, className)}
        {...(props as React.ButtonHTMLAttributes<HTMLButtonElement>)}
      >
        {children}
        <ChevronDownIcon className="pointer-events-none size-4 text-muted-foreground" />
      </button>
    )
  }

  return (
    <SelectPrimitive.Trigger
      data-slot="select-trigger"
      data-size={size}
      disabled={disabled}
      onClick={onClick}
      className={cn(triggerBaseClasses, className)}
      {...props}
    >
      {children}
      <SelectPrimitive.Icon asChild>
        <ChevronDownIcon className="pointer-events-none size-4 text-muted-foreground" />
      </SelectPrimitive.Icon>
    </SelectPrimitive.Trigger>
  )
}

function SelectContent({
  className,
  children,
  position = "item-aligned",
  align = "center",
  title,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Content> & {
  title?: string
}) {
  const ctx = React.useContext(SelectMobileContext)

  if (ctx && !ctx.isDesktop) {
    const sheetTitle =
      title ||
      (typeof ctx.placeholderFallback === "string" && ctx.placeholderFallback) ||
      "Seleccionar opción"

    return (
      <Sheet open={ctx.open} onOpenChange={ctx.setOpen}>
        <SheetContent
          side="bottom"
          showCloseButton={true}
          className="sm:hidden overflow-hidden bg-white dark:bg-[#212121] rounded-t-2xl border-t border-slate-200 dark:border-neutral-700/80 max-h-[75vh] p-0 gap-0 pb-[env(safe-area-inset-bottom)]"
        >
          <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-neutral-600 mx-auto mt-2.5 mb-1 shrink-0" />
          <SheetHeader className="px-5 py-3 border-b border-slate-100 dark:border-neutral-800 text-left pr-16">
            <SheetTitle className="text-base font-bold text-slate-900 dark:text-white truncate">
              {sheetTitle}
            </SheetTitle>
            <SheetDescription className="sr-only">{sheetTitle}</SheetDescription>
          </SheetHeader>

          <ScrollArea data-lenis-prevent="" className="max-h-[calc(75vh-5rem)] w-full">
            <div className="space-y-1 min-w-0 p-2.5">
              {ctx.entries.map((entry, idx) => {
                if (entry.kind === "label") {
                  return (
                    <div
                      key={`select-label-${idx}`}
                      className="px-4 py-1.5 text-xs font-semibold text-muted-foreground"
                    >
                      {entry.label}
                    </div>
                  )
                }
                if (entry.kind === "separator") {
                  return <div key={`select-sep-${idx}`} className="my-1 h-px bg-border" />
                }

                const isSelected = ctx.value === entry.value
                return (
                  <button
                    key={entry.value}
                    type="button"
                    disabled={entry.disabled}
                    onClick={() => {
                      ctx.onSelectValue(entry.value)
                      ctx.setOpen(false)
                    }}
                    className={cn(
                      "w-full min-w-0 px-4 py-3.5 rounded-xl flex items-center justify-between gap-3 text-left text-base font-semibold transition-colors disabled:pointer-events-none disabled:opacity-50",
                      isSelected
                        ? "font-bold"
                        : "text-slate-800 dark:text-neutral-200 hover:bg-slate-100 dark:hover:bg-neutral-800 active:bg-slate-100 dark:active:bg-neutral-800"
                    )}
                    style={
                      isSelected
                        ? {
                            backgroundColor: "rgba(var(--brand-primary-rgb, 30, 81, 68), 0.1)",
                            color: "var(--brand-primary, currentColor)",
                          }
                        : undefined
                    }
                  >
                    <span className="truncate">{entry.label}</span>
                    {isSelected && <CheckIcon className="size-5 shrink-0" />}
                  </button>
                )
              })}
            </div>
          </ScrollArea>
        </SheetContent>
      </Sheet>
    )
  }

  return (
    <SelectPrimitive.Portal>
      <SelectPrimitive.Content
        data-slot="select-content"
        data-align-trigger={position === "item-aligned"}
        className={cn("relative z-50 max-h-(--radix-select-content-available-height) min-w-36 origin-(--radix-select-content-transform-origin) overflow-x-hidden overflow-y-auto rounded-lg bg-popover text-popover-foreground shadow-md ring-1 ring-foreground/10 duration-100 data-[align-trigger=true]:animate-none data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95", position ==="popper"&&"data-[side=bottom]:translate-y-1 data-[side=left]:-translate-x-1 data-[side=right]:translate-x-1 data-[side=top]:-translate-y-1", className )}
        position={position}
        align={align}
        {...props}
      >
        <SelectScrollUpButton />
        <SelectPrimitive.Viewport
          data-position={position}
          className={cn(
            "data-[position=popper]:h-(--radix-select-trigger-height) data-[position=popper]:w-full data-[position=popper]:min-w-(--radix-select-trigger-width)",
            position === "popper" && ""
          )}
        >
          {children}
        </SelectPrimitive.Viewport>
        <SelectScrollDownButton />
      </SelectPrimitive.Content>
    </SelectPrimitive.Portal>
  )
}

function SelectLabel({
  className,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Label>) {
  return (
    <SelectPrimitive.Label
      data-slot="select-label"
      className={cn("px-1.5 py-1 text-xs text-muted-foreground", className)}
      {...props}
    />
  )
}

function SelectItem({
  className,
  children,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Item>) {
  return (
    <SelectPrimitive.Item
      data-slot="select-item"
      className={cn(
        "relative flex w-full cursor-default items-center gap-1.5 rounded-md py-1 pr-8 pl-1.5 text-sm outline-hidden select-none focus:bg-accent focus:text-accent-foreground not-data-[variant=destructive]:focus:**:text-accent-foreground data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 *:[span]:last:flex *:[span]:last:items-center *:[span]:last:gap-2",
        className
      )}
      {...props}
    >
      <span className="pointer-events-none absolute right-2 flex size-4 items-center justify-center">
        <SelectPrimitive.ItemIndicator>
          <CheckIcon className="pointer-events-none" />
        </SelectPrimitive.ItemIndicator>
      </span>
      <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
    </SelectPrimitive.Item>
  )
}

function SelectSeparator({
  className,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Separator>) {
  return (
    <SelectPrimitive.Separator
      data-slot="select-separator"
      className={cn("pointer-events-none -mx-1 my-1 h-px bg-border", className)}
      {...props}
    />
  )
}

function SelectScrollUpButton({
  className,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.ScrollUpButton>) {
  return (
    <SelectPrimitive.ScrollUpButton
      data-slot="select-scroll-up-button"
      className={cn(
        "z-10 flex cursor-default items-center justify-center bg-popover py-1 [&_svg:not([class*='size-'])]:size-4",
        className
      )}
      {...props}
    >
      <ChevronUpIcon />
    </SelectPrimitive.ScrollUpButton>
  )
}

function SelectScrollDownButton({
  className,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.ScrollDownButton>) {
  return (
    <SelectPrimitive.ScrollDownButton
      data-slot="select-scroll-down-button"
      className={cn(
        "z-10 flex cursor-default items-center justify-center bg-popover py-1 [&_svg:not([class*='size-'])]:size-4",
        className
      )}
      {...props}
    >
      <ChevronDownIcon />
    </SelectPrimitive.ScrollDownButton>
  )
}

export {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectScrollDownButton,
  SelectScrollUpButton,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
}
