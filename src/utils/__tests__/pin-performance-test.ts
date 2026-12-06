import { recordPinDuration } from '@/utils/pin-performance';

describe('PIN performance diagnostics', () => {
  const originalNodeEnv = process.env.NODE_ENV;

  afterEach(() => {
    process.env.NODE_ENV = originalNodeEnv;
    jest.restoreAllMocks();
  });

  it('does not emit timing diagnostics in production', () => {
    const info = jest.spyOn(console, 'info').mockImplementation(() => undefined);
    process.env.NODE_ENV = 'production';

    recordPinDuration('pin_verification', 0);

    expect(info).not.toHaveBeenCalled();
  });

  it('retains duration-only diagnostics during development', () => {
    const info = jest.spyOn(console, 'info').mockImplementation(() => undefined);
    process.env.NODE_ENV = 'development';

    recordPinDuration('pin_verification', 0);

    expect(info).toHaveBeenCalledTimes(1);
    expect(info.mock.calls[0]?.[0]).toMatch(/pin_verification duration_ms=\d+\.\d/);
  });
});
