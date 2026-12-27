import { NativeSignedOut } from "@/components/shell/native-session";
import { StopLivePresence } from "@/lib/use-live-presence";

/**
 * The signed-out side (just /login). Its only job beyond rendering the page is
 * telling the native app, and the team's presence list, that nobody is signed
 * in any more.
 */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children}
      <NativeSignedOut />
      <StopLivePresence />
    </>
  );
}
