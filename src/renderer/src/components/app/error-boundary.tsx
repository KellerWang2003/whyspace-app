import { Component, type ErrorInfo, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Rare } from '@/app/rare-states'
import { reportError } from '@/lib/errors'

// When a screen throws while it draws, React empties the whole window. This catches it instead and shows
// "Something went wrong" (docs/states.md) with Reload and Back to Today. In `npm run dev` it also shows what broke,
// so it can be fixed. Around the page it keeps the nav; around the app it catches anything else. `resetKey` (the
// page's link) clears it when you go somewhere else. The built apps also tell Whyspace what broke (lib/errors.ts).
type Props = { children: ReactNode; resetKey?: string; fullWindow?: boolean }
type State = { error: Error | null; key?: string }

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null, key: this.props.resetKey }

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error }
  }

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    return props.resetKey !== state.key ? { error: null, key: props.resetKey } : null
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Whyspace: a screen broke while drawing', error, info.componentStack)
    reportError('screen', error, info.componentStack ?? undefined)
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children
    return (
      <div
        role="alert"
        className={this.props.fullWindow ? 'flex h-svh bg-background' : 'flex min-h-0 flex-1'}
      >
        <Rare
          art="went-wrong"
          title="Something went wrong"
          description={import.meta.env.DEV ? `${error.name}: ${error.message}` : undefined}
          action={
            <div className="flex gap-2">
              <Button onClick={() => window.location.reload()}>Reload</Button>
              <Button variant="outline" onClick={() => (window.location.hash = '#/today')}>
                Back to Today
              </Button>
            </div>
          }
        />
      </div>
    )
  }
}
