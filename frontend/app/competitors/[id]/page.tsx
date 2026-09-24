import { redirect } from "next/navigation";

export default function CompetitorPage({ params }: { params: { id: string } }) {
  redirect(`/companies/agent/${params.id}`);
}
