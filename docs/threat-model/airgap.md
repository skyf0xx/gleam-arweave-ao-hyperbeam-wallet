# Airgap mode

Airgap mode lets users sign transactions on an offline phone.

- The app warns users if it detects an active network connection.
- Users can inspect decoded requests before signing. Message requests
  appear as raw text.
- The extension compares the returned signed bytes with the approved
  request.
- Backup sync stays off. Users move keys off the phone by hand.
- The app recommends a new account when users have used a key online.
- Users unlock the app to disable airgap mode.

_Still a finding if:_

- The phone signs data that differs from the data it displayed.
- Backup sync continues while airgap mode is on.
- Airgap mode turns off without unlocking.

Out of scope: the phone connecting to a network, malware on the phone and
physical access to the device.
