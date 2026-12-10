"use client";

import { useEffect, useRef } from "react";

import { PageFrame } from "@/components/shell/page-frame";
import { NotificationList } from "@/components/shell/notification-list";
import { useActivity } from "@/lib/use-activity";

/** The Notifications tab: the latest comments from the team. What was new is read once you leave, so it can still be seen while you are here. */
export default function NotificationsPage() {
  const feed = useActivity();

  const readAll = useRef(feed.readAll);
  useEffect(() => {
    readAll.current = feed.readAll;
  });
  useEffect(() => () => void readAll.current(), []);

  return (
    <PageFrame narrow title="Notifications">
      <NotificationList feed={feed} onNavigate={feed.readAll} listClassName="[&>li+li:not([data-day])]:border-t [&>li]:border-divider" />
    </PageFrame>
  );
}
