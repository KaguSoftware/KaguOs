import { redirect } from "next/navigation";

// Contracts moved into Finance (2026-12-16); the Management section is hidden.
export default function ContractsRedirect() {
  redirect("/finance/contracts");
}