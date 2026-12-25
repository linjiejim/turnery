import type * as React from "react"
import { Link } from "react-router"
import { COURSES } from "jim-learn/courses"
import { isEn } from "@/lib/i18n"

const cls = "underline underline-offset-4 hover:text-foreground"

/** A link inside a lesson's running text, to another page of this course. */
export function TextLink({ to, children }: { to: string; children: React.ReactNode }) {
  return (
    <Link to={to} className={cls}>
      {children}
    </Link>
  )
}

/** A link inside a lesson's running text to a page of a sister course (jim-learn/courses), in the page's language. Opens in a new tab: the lesson stays where it is. */
export function CourseLink({ course, path, children }: { course: string; path: string; children: React.ReactNode }) {
  const c = COURSES.find((x) => x.id === course)!
  return (
    <a href={((isEn && c.urlEn) || c.url) + path} target="_blank" rel="noreferrer" className={cls}>
      {children}
    </a>
  )
}
