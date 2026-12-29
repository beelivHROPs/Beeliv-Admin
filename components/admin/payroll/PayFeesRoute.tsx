"use client";

/** /admin/clients/payroll/account: the desktop "Payment account and fee" page; phones get the approved phone page. */
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useIsPhone } from "@/components/admin/phone/useIsPhone";
import { PayFeesPage } from "./FeeSettings";
import { PhonePaymentAccount } from "./PaymentAccount";

export function PayFeesRoute() {
  const phone = useIsPhone();
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  if (phone) return <PhonePaymentAccount editing={editing} onEdit={() => setEditing(true)} onDone={() => (editing ? setEditing(false) : router.back())} />;
  return <PayFeesPage />;
}
