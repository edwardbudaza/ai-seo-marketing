import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default function Home() {
  return (
    <main className="mx-auto flex min-h-screen max-w-xl items-center p-8">
      <Card className="w-full">
        <CardHeader>
          <CardTitle>ai-seo-marketing</CardTitle>
        </CardHeader>
        <CardContent className="flex items-center justify-between">
          <p className="text-sm text-muted-foreground">Running on Cloudflare Workers.</p>
          <Button>Get started</Button>
        </CardContent>
      </Card>
    </main>
  );
}
