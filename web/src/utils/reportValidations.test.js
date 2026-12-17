import { shouldRequireBuktiLink } from './reportValidations';
import { STATUS } from './status';

describe('shouldRequireBuktiLink', () => {
  it('returns false for status sedang dikerjakan', () => {
    expect(shouldRequireBuktiLink(STATUS.SEDANG_DIKERJAKAN)).toBe(false);
  });

  it('returns true for status selesai dikerjakan', () => {
    expect(shouldRequireBuktiLink(STATUS.SELESAI_DIKERJAKAN)).toBe(true);
  });

  it('returns false for other statuses', () => {
    expect(shouldRequireBuktiLink(STATUS.BELUM)).toBe(false);
    expect(shouldRequireBuktiLink('status tidak dikenal')).toBe(false);
  });
});
