import * as React from 'react';
import { Toaster as SonnerToaster, type ToasterProps } from 'sonner';

export function Toaster({ ...props }: ToasterProps) {
  return (
    <SonnerToaster
      position="top-center"
      closeButton={false}
      toastOptions={{
        unstyled: true,
        classNames: {
          toast: 'w-auto max-w-[calc(100vw-2rem)] sm:max-w-md mx-auto',
        },
      }}
      {...props}
    />
  );
}
