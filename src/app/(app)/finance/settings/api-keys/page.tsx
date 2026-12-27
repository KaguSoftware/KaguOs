import { redirect } from "next/navigation";

/** Keys open the whole platform now, so they live in Admin. */
export default function MovedApiKeysPage() {
  redirect("/admin/api");
}
