import { InvoiceFile } from "@imhogen/ui/components/invoice-file"
import type { ClientEmail } from "@/lib/client-email"

// An email IMHOGEN sent the client, as the client reads it: the subject as
// the heading, who sent it and when on one line, the message at reading size,
// then the files that came with it. The sheet the staff fill in to send it is
// theirs; the client gets only the email.
export function ClientEmailView({ email }: { email: ClientEmail }) {
  return (
    <article aria-label="Email" className="flex flex-col gap-6">
      <header className="flex flex-col gap-3 border-b border-[var(--rule)] pb-5">
        <h2 className="text-2xl font-semibold tracking-tight text-balance break-words sm:text-3xl">
          {email.subject}
        </h2>
        <div className="flex flex-col gap-1 text-sm text-muted-foreground sm:flex-row sm:justify-between sm:gap-4">
          <p>
            From{" "}
            <span className="text-foreground">
              {email.from ? `${email.from}, IMHOGEN` : "IMHOGEN"}
            </span>
          </p>
          <p className="tabular-nums">
            <time>{email.sentAt}</time>
          </p>
        </div>
      </header>
      {email.facts.length > 0 && (
        <dl className="flex flex-wrap gap-x-10 gap-y-4">
          {email.facts.map((fact) => (
            <div key={fact.label} className="flex min-w-0 flex-col gap-1">
              <dt className="text-xs text-muted-foreground">{fact.label}</dt>
              <dd className="font-medium break-words">{fact.value}</dd>
            </div>
          ))}
        </dl>
      )}
      <div className="max-w-[68ch] text-base leading-7 break-words whitespace-pre-line text-foreground sm:text-[1.0625rem] sm:leading-8">
        {email.body}
      </div>
      {email.attachments.length > 0 && (
        <section aria-label="Attachments" className="flex flex-col gap-3">
          {email.attachments.map((file) => (
            <InvoiceFile
              key={file.href}
              label={file.label}
              fileName={file.name}
              href={file.href}
              downloadHref={file.downloadHref}
            />
          ))}
        </section>
      )}
    </article>
  )
}
