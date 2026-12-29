import * as repo from '../../repositories/templateVariable.repository';
import type { UpdateTemplateVariableDto } from '../../repositories/templateVariable.repository';
import { TEMPLATE_INPUT_TYPES } from './requestFields';

const assertInputType = (inputType: unknown) => {
  if (typeof inputType !== 'string' || !TEMPLATE_INPUT_TYPES.includes(inputType)) {
    throw Object.assign(
      new Error(`inputType must be one of: ${TEMPLATE_INPUT_TYPES.join(', ')}`),
      { statusCode: 400 }
    );
  }
};

export const getAllVariables = () => repo.findAll();

export const createVariable = async (dto: {
  key: string;
  label: string;
  description?: string;
  inputType?: string;
  options?: unknown[];
}) => {
  if (dto.inputType !== undefined && dto.inputType !== null) assertInputType(dto.inputType);
  const key = dto.key.replace(/[^a-z0-9_]/gi, '_').toLowerCase();
  const existing = await repo.findByKey(key);
  if (existing) {
    throw Object.assign(new Error('Key already exists'), { statusCode: 400 });
  }
  return repo.create({
    key,
    label: dto.label,
    description: dto.description?.trim() || undefined,
    inputType: dto.inputType ?? 'auto',
    options: dto.options ? JSON.stringify(dto.options) : undefined,
  });
};

export const updateVariable = (id: number, dto: UpdateTemplateVariableDto & { options?: unknown[] }) => {
  const { options, ...rest } = dto as any;
  if (rest.inputType !== undefined) assertInputType(rest.inputType);
  return repo.updateById(id, {
    ...rest,
    // An emptied description arrives as '' — store it as cleared (null)
    ...(typeof rest.description === 'string' ? { description: rest.description.trim() || null } : {}),
    ...(options !== undefined ? { options: JSON.stringify(options) } : {}),
  });
};

export const deleteVariable = async (id: number) => {
  const v = await repo.findById(id);
  if (!v) throw Object.assign(new Error('Variable not found'), { statusCode: 404 });
  return repo.removeById(id);
};
