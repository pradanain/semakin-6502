import { STATUS } from './status';

export function shouldRequireBuktiLink(status) {
  return status === STATUS.SELESAI_DIKERJAKAN;
}

export default shouldRequireBuktiLink;
