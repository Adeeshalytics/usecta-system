import { redirect } from "next/navigation";

export default function TraderPage({ params }: { params: { id: string } }) {
  redirect(`/companies/trader/${params.id}`);
}
