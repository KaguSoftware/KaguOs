import { NativeSignedOut } from "@/components/shell/native-session";

/**
 * The signed-out side (just /login). Its only job beyond rendering the page is
 * telling the native app that nobody is signed in any more.
 */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children}
      <NativeSignedOut />
    </>
  );
}
