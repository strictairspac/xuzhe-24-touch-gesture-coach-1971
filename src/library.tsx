import type { ButtonHTMLAttributes, ReactNode } from 'react'
import type { Tone } from './core/types'
import { MantineProvider, Button as ButtonControl, Badge } from '@mantine/core'
import '@mantine/core/styles.css'

const classes = (primary: boolean, existing?: string) => ['app-button', primary ? 'primary' : 'secondary', existing ?? ''].join(' ')
type ButtonProps = Pick<ButtonHTMLAttributes<HTMLButtonElement>, 'type' | 'onClick' | 'disabled' | 'aria-label' | 'className' | 'title'> & {
  primary?: boolean
  testId?: string
  children: ReactNode
}

export function Button({ primary = false, className, testId, children, ...props }: ButtonProps) {
  return <ButtonControl data-testid={testId} {...props} className={classes(primary, className)}>{children}</ButtonControl>
}

export function StatusPill({ tone = 'neutral', testId, children }: { tone?: Tone; testId?: string; children: ReactNode }) {
  const badge = <Badge size="sm" className={"pill " + tone}>{children}</Badge>
  return testId ? <span data-testid={testId} className="pill-test-wrap">{badge}</span> : badge
}

export function LibraryRoot({ children }: { children: ReactNode }) {
  return <MantineProvider>{children}</MantineProvider>
}
