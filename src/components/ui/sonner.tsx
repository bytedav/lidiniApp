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
          toast: 'w-[calc(100vw-1.5rem)] md:w-[24rem] max-w-[calc(100vw-1.5rem)] md:max-w-[25rem] mx-auto',
        },
      }}
      {...props}
    />
  );
}
