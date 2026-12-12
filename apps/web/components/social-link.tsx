import type * as React from "react";
import type { ReactNode } from "react";

interface SocialLinkProps {
  readonly children: ReactNode;
  readonly external?: boolean;
  readonly href: string;
  readonly label: string;
}

export function SocialLink<Props extends SocialLinkProps>({
  children,
  external = false,
  href,
  label,
}: Readonly<Props>): React.JSX.Element {
  return (
    <a
      className="block size-8 fill-current text-current opacity-30 transition-opacity duration-500 hover:opacity-80 focus-visible:rounded-sm focus-visible:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-current [&_svg]:size-full"
      href={href}
      aria-label={label}
      rel={external ? "noreferrer" : undefined}
      target={external ? "_blank" : undefined}
    >
      {children}
    </a>
  );
}
