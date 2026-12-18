import { redirect } from "next/navigation";

// Contracts moved into Finance (2026-12-16).
export default function NewContractRedirect() {
  redirect("/finance/contracts/new");
}