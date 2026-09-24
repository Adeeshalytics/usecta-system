import { redirect } from "next/navigation";

export default function CompetitorsPage() {
  redirect("/companies?type=agent");
}
