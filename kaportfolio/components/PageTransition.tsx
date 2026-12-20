import { ViewTransition, type ReactNode } from "react";

// The animation (globals.css) for each kind of navigation; links pick one with transitionTypes.
// Anything else, like a refresh or the browser's back button, swaps the page at once.
const BY_TYPE = { "nav-forward": "nav-forward", "nav-back": "nav-back", default: "none" };

/** Wraps a page so it slides away and in when a link leads from one page to another. */
export default function PageTransition({ children }: { children: ReactNode }) {
  return (
    <ViewTransition enter={BY_TYPE} exit={BY_TYPE} default="none">
      {children}
    </ViewTransition>
  );
}
