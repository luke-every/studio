/**
 * The studio's own components that the design system canvas can place, as plain data: read by the browser (to list them), by the server (to read each one's
 * props from its file) and by scripts/check-design-system.mjs. `label` is the name the component is exported under. `src/components/design-system/stage-components.tsx`
 * draws each by `id`, and the check fails when the two lists differ.
 */
export const STUDIO_CANVAS = "design-system";

export type StudioComponent = {
  id: string;
  label: string;
  group: string;
  /** Where it is written, from the project's folder. */
  file: string;
  /** About how big it comes out, so a frame it is dropped into starts near that; the real size replaces it as soon as the page has said. */
  size: { width: number; height: number };
};

export const STUDIO_COMPONENTS: StudioComponent[] = [
  { id: "button", label: "Button", group: "Buttons", file: "src/components/ui/button.tsx", size: { width: 96, height: 40 } },
  { id: "icon-button", label: "IconButton", group: "Buttons", file: "src/components/ui/button.tsx", size: { width: 40, height: 36 } },
  { id: "chip", label: "Chip", group: "Status", file: "src/components/ui/chip.tsx", size: { width: 80, height: 20 } },
  { id: "dot", label: "Dot", group: "Status", file: "src/components/ui/chip.tsx", size: { width: 8, height: 8 } },
  { id: "toggle", label: "Toggle", group: "Controls", file: "src/components/ui/toggle.tsx", size: { width: 160, height: 36 } },
  { id: "dialog", label: "DialogForm", group: "Overlays", file: "src/components/ui/dialog-form.tsx", size: { width: 512, height: 300 } },
  { id: "step-dialog", label: "MotionStepModal", group: "Overlays", file: "src/components/motion/motion-step-modal.tsx", size: { width: 512, height: 300 } },
  { id: "choice-cards", label: "ChoiceCards", group: "Controls", file: "src/components/ui/choice-cards.tsx", size: { width: 360, height: 140 } },
  { id: "tip", label: "Tip", group: "Overlays", file: "src/components/ui/tip.tsx", size: { width: 40, height: 80 } },
  { id: "toast", label: "Toast", group: "Overlays", file: "src/components/ui/toast.tsx", size: { width: 360, height: 96 } },
  { id: "confirm", label: "ConfirmPopover", group: "Overlays", file: "src/components/ui/confirm-popover.tsx", size: { width: 256, height: 224 } },
  { id: "menu", label: "MotionPopover", group: "Overlays", file: "src/components/motion/motion-popover.tsx", size: { width: 256, height: 224 } },
  { id: "stamp", label: "Stamp", group: "Text", file: "src/components/ui/stamp.tsx", size: { width: 80, height: 16 } },
  { id: "linked-text", label: "LinkedText", group: "Text", file: "src/components/ui/linked-text.tsx", size: { width: 200, height: 20 } },
  { id: "user-avatar", label: "UserAvatar", group: "People", file: "src/components/shell/user-avatar.tsx", size: { width: 32, height: 32 } },
  { id: "avatar-stack", label: "AvatarStack", group: "People", file: "src/components/shell/user-avatar.tsx", size: { width: 96, height: 40 } },
  { id: "theme-row", label: "ThemeRow", group: "Controls", file: "src/components/shell/theme-row.tsx", size: { width: 256, height: 36 } },
  { id: "panel-title", label: "PanelTitle", group: "Panels", file: "src/components/prototype/edit-fields.tsx", size: { width: 288, height: 64 } },
  { id: "panel-section", label: "Section", group: "Panels", file: "src/components/prototype/edit-fields.tsx", size: { width: 288, height: 96 } },
  { id: "number-field", label: "NumberField", group: "Panels", file: "src/components/prototype/edit-fields.tsx", size: { width: 160, height: 56 } },
  { id: "size-field", label: "SizeField", group: "Panels", file: "src/components/prototype/edit-fields.tsx", size: { width: 160, height: 36 } },
  { id: "select-field", label: "SelectField", group: "Panels", file: "src/components/prototype/edit-fields.tsx", size: { width: 160, height: 56 } },
  { id: "choice", label: "Choice", group: "Panels", file: "src/components/prototype/edit-fields.tsx", size: { width: 160, height: 56 } },
  { id: "color-field", label: "ColorField", group: "Panels", file: "src/components/prototype/edit-fields.tsx", size: { width: 160, height: 56 } },
  { id: "check", label: "Check", group: "Panels", file: "src/components/prototype/edit-fields.tsx", size: { width: 120, height: 20 } },
  { id: "panel-button", label: "PanelButton", group: "Panels", file: "src/components/prototype/edit-fields.tsx", size: { width: 24, height: 24 } },
  { id: "align-grid", label: "AlignGrid", group: "Panels", file: "src/components/prototype/edit-fields.tsx", size: { width: 72, height: 72 } },
  { id: "panel-empty", label: "PanelEmpty", group: "Panels", file: "src/components/prototype/panel-empty.tsx", size: { width: 288, height: 192 } },
  { id: "comment-pin", label: "Pin", group: "Comments", file: "src/components/prototype/comment-parts.tsx", size: { width: 64, height: 56 } },
  { id: "composer", label: "Composer", group: "Comments", file: "src/components/prototype/comment-parts.tsx", size: { width: 288, height: 120 } },
  { id: "kind-chip", label: "KindChip", group: "Comments", file: "src/components/prototype/comment-kind.tsx", size: { width: 64, height: 20 } },
  { id: "kind-picker", label: "KindPicker", group: "Comments", file: "src/components/prototype/comment-kind.tsx", size: { width: 160, height: 32 } },
  { id: "like-button", label: "LikeButton", group: "Comments", file: "src/components/prototype/comment-like.tsx", size: { width: 56, height: 28 } },
  { id: "resolve-toggle", label: "ResolveToggle", group: "Comments", file: "src/components/prototype/comment-parts.tsx", size: { width: 32, height: 32 } },
  { id: "replies", label: "Replies", group: "Comments", file: "src/components/prototype/comment-parts.tsx", size: { width: 288, height: 160 } },
  { id: "comment-card", label: "CommentCard", group: "Comments", file: "src/components/prototype/comment-parts.tsx", size: { width: 320, height: 320 } },
  { id: "token-field", label: "TokenField", group: "Panels", file: "src/components/prototype/edit-fields.tsx", size: { width: 160, height: 56 } },
  { id: "colour-field", label: "ColourField", group: "Panels", file: "src/components/prototype/edit-fields.tsx", size: { width: 160, height: 56 } },
  { id: "preset-menu", label: "PresetMenu", group: "Panels", file: "src/components/prototype/edit-fields.tsx", size: { width: 32, height: 32 } },
  { id: "page-panel", label: "PagePanel", group: "Panels", file: "src/components/prototype/page-panel.tsx", size: { width: 288, height: 384 } },
  { id: "notes-panel", label: "NotesPanel", group: "Panels", file: "src/components/prototype/notes-panel.tsx", size: { width: 288, height: 384 } },
  { id: "layers-panel", label: "LayersPanel", group: "Panels", file: "src/components/prototype/layers-panel.tsx", size: { width: 288, height: 384 } },
  { id: "controls-panel", label: "ControlsPanel", group: "Panels", file: "src/components/prototype/controls-panel.tsx", size: { width: 288, height: 384 } },
  { id: "comments-panel", label: "CommentsPanel", group: "Panels", file: "src/components/prototype/comments-panel.tsx", size: { width: 288, height: 384 } },
  { id: "unread-badge", label: "UnreadBadge", group: "Status", file: "src/components/shell/notifications-menu.tsx", size: { width: 16, height: 16 } },
  { id: "logo", label: "Logo", group: "Status", file: "src/components/shell/logo.tsx", size: { width: 32, height: 32 } },
  { id: "view-menu", label: "ViewMenu", group: "Overlays", file: "src/components/prototype/view-menu.tsx", size: { width: 256, height: 288 } },
  { id: "all-menus", label: "AllMenus", group: "Menus", file: "src/components/design-system/stage-studio.tsx", size: { width: 400, height: 288 } },
  { id: "share-menu", label: "ShareMenu", group: "Menus", file: "src/components/prototype/share-menu.tsx", size: { width: 256, height: 288 } },
  { id: "version-menu", label: "VersionMenu", group: "Menus", file: "src/components/prototype/version-menu.tsx", size: { width: 256, height: 288 } },
  { id: "prototype-menu", label: "PrototypeMenu", group: "Menus", file: "src/components/prototype/prototype-menu.tsx", size: { width: 256, height: 288 } },
  { id: "ask-menu", label: "AskMenu", group: "Menus", file: "src/components/prototype/ask-menu.tsx", size: { width: 256, height: 288 } },
  { id: "canvas-name-menu", label: "CanvasNameMenu", group: "Menus", file: "src/components/prototype/canvas-name-menu.tsx", size: { width: 256, height: 288 } },
  { id: "canvas-view-menu", label: "CanvasViewMenu", group: "Menus", file: "src/components/prototype/canvas-view-menu.tsx", size: { width: 256, height: 288 } },
  { id: "notifications-menu", label: "NotificationsMenu", group: "Menus", file: "src/components/shell/notifications-menu.tsx", size: { width: 320, height: 320 } },
  { id: "user-menu", label: "UserMenu", group: "Menus", file: "src/components/shell/user-menu.tsx", size: { width: 256, height: 288 } },
  { id: "team-menu", label: "TeamMenu", group: "Menus", file: "src/components/shell/team-menu.tsx", size: { width: 256, height: 288 } },
  { id: "shared-docs-menu", label: "SharedDocsMenu", group: "Menus", file: "src/components/share/shared-docs-menu.tsx", size: { width: 256, height: 288 } },
  { id: "rename-dialog", label: "RenameDialog", group: "Dialogs", file: "src/components/prototype/prototype-menu.tsx", size: { width: 96, height: 40 } },
  { id: "archive-dialog", label: "ArchiveDialog", group: "Dialogs", file: "src/components/prototype/prototype-menu.tsx", size: { width: 96, height: 40 } },
  { id: "delete-version-dialog", label: "DeleteVersionDialog", group: "Dialogs", file: "src/components/prototype/prototype-menu.tsx", size: { width: 128, height: 40 } },
  { id: "delete-prototype-dialog", label: "DeletePrototypeDialog", group: "Dialogs", file: "src/components/prototype/prototype-menu.tsx", size: { width: 144, height: 40 } },
  { id: "links-dialog", label: "LinksDialog", group: "Dialogs", file: "src/components/prototype/prototype-links.tsx", size: { width: 96, height: 40 } },
  { id: "push-dialog", label: "PushDialog", group: "Dialogs", file: "src/components/prototype/push-dialog.tsx", size: { width: 96, height: 40 } },
  { id: "request-review-dialog", label: "RequestReviewDialog", group: "Dialogs", file: "src/components/prototype/request-review-dialog.tsx", size: { width: 144, height: 40 } },
  { id: "new-prototype-dialog", label: "NewPrototypeDialog", group: "Dialogs", file: "src/components/shell/new-prototype-dialog.tsx", size: { width: 144, height: 40 } },
  { id: "settings-dialog", label: "SettingsDialog", group: "Dialogs", file: "src/components/shell/settings-dialog.tsx", size: { width: 96, height: 40 } },
  { id: "setup-dialog", label: "SetupDialog", group: "Dialogs", file: "src/components/onboarding/setup-dialog.tsx", size: { width: 112, height: 40 } },
  { id: "remix-dialog", label: "RemixDialog", group: "Dialogs", file: "src/components/prototype/remix-dialog.tsx", size: { width: 96, height: 40 } },
  { id: "edit-profile-modal", label: "EditProfileModal", group: "Dialogs", file: "src/components/shell/profile-modal.tsx", size: { width: 128, height: 40 } },
  { id: "welcome-modal", label: "WelcomeModal", group: "Dialogs", file: "src/components/share/welcome-modal.tsx", size: { width: 96, height: 40 } },
  { id: "user-picker", label: "UserPicker", group: "Dialogs", file: "src/components/shell/user-picker.tsx", size: { width: 160, height: 40 } },
  { id: "search-dialog", label: "SearchDialog", group: "Dialogs", file: "src/components/shell/search-dialog.tsx", size: { width: 96, height: 40 } },
  { id: "copy-doc-dialog", label: "CopyDocDialog", group: "Dialogs", file: "src/components/prototype/copy-doc-dialog.tsx", size: { width: 112, height: 40 } },
  { id: "copy-import-dialog", label: "CopyImportDialog", group: "Dialogs", file: "src/components/prototype/copy-import-dialog.tsx", size: { width: 128, height: 40 } },
  { id: "copy-update-dialog", label: "CopyUpdateDialog", group: "Dialogs", file: "src/components/prototype/copy-update-dialog.tsx", size: { width: 128, height: 40 } },
  { id: "bunch-panel", label: "BunchPanel", group: "Panels", file: "src/components/prototype/frame-panel.tsx", size: { width: 288, height: 96 } },
  { id: "multi-panel", label: "MultiPanel", group: "Panels", file: "src/components/prototype/frame-panel.tsx", size: { width: 288, height: 384 } },
  { id: "frame-panel", label: "FramePanel", group: "Panels", file: "src/components/prototype/frame-panel.tsx", size: { width: 288, height: 576 } },
  { id: "components-panel", label: "ComponentsPanel", group: "Panels", file: "src/components/prototype/components-panel.tsx", size: { width: 288, height: 384 } },
  { id: "check-mark", label: "CheckMark", group: "Controls", file: "src/components/ui/check-mark.tsx", size: { width: 16, height: 16 } },
];

/** Where a canvas's components are drawn: this studio's own stage for the design system, and nothing else (the stage prototype's, for any other canvas). */
export const stageOf = (slug?: string) => (slug === STUDIO_CANVAS ? "/studio-stage" : undefined);
