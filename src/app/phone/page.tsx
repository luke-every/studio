import { PhoneWelcome } from "@/components/welcome/phone-welcome";

/**
 * Where a phone lands from the Add to phone code in the Mac's Settings: how to put the studio on its home screen. Opened from the home
 * screen it goes straight on to Live. Also where a device without a pass is sent (`?locked=1`), and a code that ran out (`?expired=1`).
 */
export default function PhonePage() {
  return <PhoneWelcome />;
}
