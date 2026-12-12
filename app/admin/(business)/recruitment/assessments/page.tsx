import { redirect } from "next/navigation";

/** The old read-only Assessments list is replaced by Tests & forms (approved DK_XTests board). Old links land there. */
export default function Page() {
  redirect("/admin/recruitment/tests");
}
