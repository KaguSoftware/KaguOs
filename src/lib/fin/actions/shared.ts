import { revalidatePath } from "next/cache";

/** Money shows up on nearly every finance screen, so a write refreshes them all. */
export const refresh = () => revalidatePath("/finance", "layout");
