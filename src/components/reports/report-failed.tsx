import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export function ReportFailed({ message, retryHref }: { message: string; retryHref: string }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">This report didn&rsquo;t finish</CardTitle>
        <CardDescription>{message}</CardDescription>
      </CardHeader>
      <CardContent>
        <Link href={retryHref} className={buttonVariants({ variant: "outline" })}>
          Try again
        </Link>
      </CardContent>
    </Card>
  );
}
