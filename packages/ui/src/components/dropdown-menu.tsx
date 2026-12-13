import { Menu } from "@base-ui/react/menu";
import { cn } from "../lib/cn";

export const DropdownMenu = Menu.Root;
export const DropdownMenuTrigger = Menu.Trigger;

export function DropdownMenuContent({
  align = "start",
  sideOffset = 4,
  className,
  ...props
}: Omit<Menu.Popup.Props, "className"> &
  Pick<Menu.Positioner.Props, "align" | "sideOffset"> & { className?: string }) {
  return (
    <Menu.Portal>
      <Menu.Positioner align={align} sideOffset={sideOffset} className="isolate z-50 outline-none">
        <Menu.Popup
          data-slot="dropdown-menu-content"
          className={cn(
            "max-h-(--available-height) overflow-y-auto rounded-md border border-border bg-popover p-1 text-sm text-foreground shadow-lg outline-none",
            "origin-(--transform-origin) motion-safe:transition-[scale,opacity] motion-safe:duration-150 motion-safe:ease-out",
            "motion-safe:data-starting-style:scale-95 motion-safe:data-starting-style:opacity-0 motion-safe:data-ending-style:scale-95 motion-safe:data-ending-style:opacity-0",
            className,
          )}
          {...props}
        />
      </Menu.Positioner>
    </Menu.Portal>
  );
}

export function DropdownMenuItem({
  className,
  ...props
}: Omit<Menu.Item.Props, "className"> & { className?: string }) {
  return (
    <Menu.Item
      data-slot="dropdown-menu-item"
      className={cn(
        "cursor-pointer rounded px-3 py-2 outline-none select-none data-highlighted:bg-muted data-disabled:pointer-events-none data-disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}
