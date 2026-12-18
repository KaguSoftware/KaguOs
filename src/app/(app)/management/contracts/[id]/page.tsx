import { redirect } from "next/navigation";

// Contracts moved into Finance (2026-12-16); old links keep working.
export default async function ContractRedirect({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/finance/contracts/${id}`);
}