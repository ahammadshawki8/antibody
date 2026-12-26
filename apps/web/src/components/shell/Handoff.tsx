"use client";

import { Component, createRef, type CSSProperties, type ReactNode } from "react";
import { reducedMotion, travel } from "@/lib/go";
import { useShift } from "@/lib/shift";

/** How long the page being left takes to clear, and how far it slides. The next one is already arriving. */
const LEAVE_MS = 300;
const SLIDE = 72;

type Props = { path: string; dir: 1 | -1; children: ReactNode };

/**
 * One step handing over to the next (Plan 7.9). Nothing cuts: a still copy of the page being left slides off
 * and fades while the new page glides in from the other side (`settle` in globals.css), and behind both the
 * Hive, which never reloads, flies to its next place. Forward moves left, back moves right.
 */
export class Handoff extends Component<Props> {
  private box = createRef<HTMLDivElement>();
  private last = createRef<HTMLDivElement>();

  /** Runs just before the old page is taken out of the document: the only moment to copy it. */
  getSnapshotBeforeUpdate(before: Props): HTMLElement | null {
    if (before.path === this.props.path || reducedMotion()) return null;
    // During the opening there is no page to leave; after a dive the camera has already left it.
    const { intro, dive } = useShift.getState();
    if ((before.path === "/" && intro !== "done") || dive) return null;
    const page = this.box.current?.querySelector<HTMLElement>(":scope > .screen-page");
    if (!page) return null;
    const copy = page.cloneNode(true) as HTMLElement;
    copy.className = "screen-last";
    copy.removeAttribute("style");
    const was = page.querySelectorAll<HTMLElement>("*");
    copy.querySelectorAll<HTMLElement>("*").forEach((el, i) => {
      const from = was[i]!;
      // Only a picture: nothing on it may answer to a guide, a label or a script.
      el.removeAttribute("id");
      el.removeAttribute("data-tour");
      if (from.scrollTop) el.dataset.scroll = String(from.scrollTop);
      if (from instanceof HTMLCanvasElement && from.width && from.height) (el as HTMLCanvasElement).getContext("2d")?.drawImage(from, 0, 0);
    });
    return copy;
  }

  componentDidUpdate(before: Props, _: unknown, copy: HTMLElement | null) {
    if (before.path !== this.props.path) Object.assign(travel, { dir: this.props.dir, at: performance.now() });
    const holder = this.last.current;
    if (!copy || !holder) return;
    holder.replaceChildren(copy);
    for (const el of copy.querySelectorAll<HTMLElement>("[data-scroll]")) el.scrollTop = Number(el.dataset.scroll);
    const leave = copy.animate(
      [
        { opacity: 1, transform: "none" },
        { opacity: 0, transform: `translate3d(${-this.props.dir * SLIDE}px, 0, 0)` },
      ],
      { duration: LEAVE_MS, easing: "cubic-bezier(0.4, 0, 0.6, 1)", fill: "forwards" },
    );
    leave.onfinish = () => copy.remove();
  }

  render() {
    const { path, dir, children } = this.props;
    return (
      <div ref={this.box} className="handoff" style={{ "--dir": dir } as CSSProperties}>
        <div key={path} className="screen-page">
          {children}
        </div>
        <div key="last" ref={this.last} aria-hidden inert />
      </div>
    );
  }
}
