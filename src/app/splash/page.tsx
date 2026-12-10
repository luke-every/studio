import { Welcome } from "@/components/welcome/welcome";

/**
 * The welcome, to look at from inside the studio. `/unlock` sends anyone
 * already in straight on, so this is the way to see the door without a
 * private window. It works the same: signing in with GitHub goes on into the studio.
 */
export default function SplashPage() {
  return <Welcome next="/" />;
}
