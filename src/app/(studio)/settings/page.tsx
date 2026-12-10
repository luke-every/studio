import { PageFrame } from "@/components/shell/page-frame";
import { SettingsBody } from "@/components/shell/settings-dialog";

/** Settings, as a page: reached from the side nav's user menu. */
export default function SettingsPage() {
  return (
    <PageFrame narrow title="Settings">
      <SettingsBody />
    </PageFrame>
  );
}
