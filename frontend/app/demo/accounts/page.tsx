import type { Metadata } from "next";
import DemoAccounts from "../../../components/demo-accounts";

export const metadata: Metadata = {title:"Demo accounts · UdyamVaani AI"};
export const dynamic = "force-dynamic";

export default function DemoAccountsPage() {
  const { DEMO_MERCHANT_EMAIL: email, DEMO_MERCHANT_PASSWORD: password } = process.env;
  const merchant = email && password ? {email, password} : undefined;
  return <DemoAccounts merchant={merchant} />;
}
