import { redirect } from "next/navigation";

export default function ManufacturersPage() {
  redirect("/companies?type=manufacturer");
}
