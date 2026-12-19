import { Component, type ErrorInfo, type ReactNode } from 'react'

interface Props {
  children: ReactNode
}

interface State {
  failed: boolean
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { failed: false }

  static getDerivedStateFromError(): State {
    return { failed: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Sujian render error:', error, info.componentStack)
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div role="alert" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24, minHeight: 160, textAlign: 'center', fontFamily: 'sans-serif' }}>
        <p style={{ margin: 0, fontSize: 15 }}>素键界面遇到异常，已暂停渲染。</p>
        <div style={{ display: 'flex', gap: 10 }}>
          <button type="button" onClick={() => this.setState({ failed: false })} style={{ padding: '8px 16px', borderRadius: 10, border: '1px solid currentColor', background: 'transparent', cursor: 'pointer' }}>重试</button>
          <button type="button" onClick={() => location.reload()} style={{ padding: '8px 16px', borderRadius: 10, border: 'none', background: '#2563eb', color: '#fff', cursor: 'pointer' }}>重新加载</button>
        </div>
      </div>
    )
  }
}
