import { Link } from 'react-router-dom';
import { LockedScreen } from '../components/HuntUI';
import { Page } from '../components/Layout';

export default function NotFound() {
  return (
    <Page>
      <LockedScreen
        title="Nothing here. Not even me."
        body="This page does not exist. The trail is elsewhere."
        action={<Link to="/hunt" className="btn btn-primary">Back to the hunt</Link>}
      />
    </Page>
  );
}
