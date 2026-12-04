import { redirect } from "next/navigation";

/** The page was called Feedback before it also held copy requests. */
export default function FeedbackPage() {
  redirect("/collaborate");
}
