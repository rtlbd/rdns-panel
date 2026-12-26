import { Component, type ReactNode } from "react";
import { t } from "./lang";

/** An error in one page leaves the others, and the way to them. */
export class Crash extends Component<{ children: ReactNode }, { isBroken: boolean }> {
  override state = { isBroken: false };
  static getDerivedStateFromError = () => ({ isBroken: true });
  override render() {
    if (!this.state.isBroken) return this.props.children;
    return (
      <>
        <div className="top"><h1>{t("পাতাটা দেখানো গেল না", "This page can't be shown")}</h1></div>
        <p className="empty">{t("প্যানেলের কোথাও ভুল হয়েছে। সার্ভারের কিছু হয়নি।", "Something went wrong in the panel. The server isn't affected.")}</p>
        <p className="ways"><button className="btn go" onClick={() => window.location.reload()}>{t("আবার খুলুন", "Load it again")}</button><a className="btn" href="#/">{t("ড্যাশবোর্ড", "Dashboard")}</a></p>
      </>
    );
  }
}
