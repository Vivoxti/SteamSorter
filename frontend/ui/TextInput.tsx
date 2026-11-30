import { FC } from 'react';
import { TextField, TextFieldProps } from 'millennium';

/** Steam's TextField forwards extra props to its <input>; the SDK typings just omit placeholder. */
export const TextInput = TextField as FC<TextFieldProps & { placeholder?: string }>;
