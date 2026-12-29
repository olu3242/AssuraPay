import { BootstrapConsole } from '../../components/bootstrap-console';

/** Authentication entry points share the same working scoped account controls as /start. */
export default function AuthPage({ params }: { params: { mode: string } }) {
  return (
    <BootstrapConsole
      mode={params.mode === 'register' ? 'register' : 'sign-in'}
    />
  );
}
