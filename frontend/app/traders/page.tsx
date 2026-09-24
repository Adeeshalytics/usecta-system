import { redirect } from "next/navigation";

export default function TradersPage() {
  redirect("/companies?type=trader");
}
