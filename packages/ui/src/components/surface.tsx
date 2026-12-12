import type { ReadonlyValue } from "@workspace/ui/lib/utils";
import type * as React from "react";
import type { ComponentPropsWithRef, ElementType } from "react";

import { cn } from "@workspace/ui/lib/utils";

type SurfaceOwnProps<Element extends ElementType> = {
  readonly as?: Element;
};

type SurfaceProps<Element extends ElementType = "div"> = SurfaceOwnProps<Element> &
  Omit<ComponentPropsWithRef<Element>, keyof SurfaceOwnProps<Element>>;

function Surface<
  Element extends ElementType = "div",
  InputProps extends SurfaceProps<Element> = SurfaceProps<Element>,
>(input: ReadonlyValue<InputProps> & { readonly as?: Element }): React.JSX.Element {
  const { as, className, ...props }: SurfaceProps<Element> = input;
  const Component = as ?? "div";

  return (
    <Component
      data-slot="surface"
      className={cn(
        "rounded-2xl border border-border/80 bg-card shadow-surface transition-[border-color,box-shadow] duration-200 ease-out motion-reduce:transition-none",
        className,
      )}
      {...props}
    />
  );
}

export { Surface };
