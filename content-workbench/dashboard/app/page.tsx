import { redirect } from "next/navigation";
import DraftStudio from "@/components/draft-studio";
export default function Page() {
  if (process.env.NODE_ENV === "production") redirect("/research");
  return <DraftStudio />;
}
