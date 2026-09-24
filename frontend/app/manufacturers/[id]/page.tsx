import { redirect } from "next/navigation";

export default function ManufacturerPage({ params }: { params: { id: string } }) {
  redirect(`/companies/manufacturer/${params.id}`);
}
