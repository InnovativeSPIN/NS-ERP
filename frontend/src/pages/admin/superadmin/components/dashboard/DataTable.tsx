import { ReactNode, useState } from 'react';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/pages/admin/superadmin/components/ui/table';
import { Input } from '@/pages/admin/superadmin/components/ui/input';
import { Button } from '@/pages/admin/superadmin/components/ui/button';
import { Search, Plus, Eye, Edit, Trash2 } from 'lucide-react';

interface Column<T> {
  key: keyof T | string;
  label: string;
  render?: (item: T, index: number) => ReactNode;
}

interface DataTableProps<T extends { id: string }> {
  data: T[];
  columns: Column<T>[];
  title: string;
  searchPlaceholder?: string;
  onAdd?: () => void;
  onView?: (item: T) => void;
  onEdit?: (item: T) => void;
  onDelete?: (item: T) => void;
  showActions?: boolean;
  canAdd?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
}

export function DataTable<T extends { id: string }>({
  data,
  columns,
  title,
  searchPlaceholder = 'Search...',
  onAdd,
  onView,
  onEdit,
  onDelete,
  showActions = true,
  canAdd = true,
  canEdit = true,
  canDelete = true,
}: DataTableProps<T>) {
  const [searchTerm, setSearchTerm] = useState('');

  const filteredData = data.filter((item) =>
    Object.values(item).some((value) =>
      String(value).toLowerCase().includes(searchTerm.toLowerCase())
    )
  );

  return (
    <div className="rounded-xl bg-card border border-border card-shadow overflow-hidden">
      {/* Header with Search and Action */}
      <div className="flex flex-col gap-4 p-4 sm:p-6 sm:flex-row sm:items-center sm:justify-between border-b border-border">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-semibold text-foreground">{title}</h3>
          <span className="text-xs font-medium text-muted-foreground bg-muted px-2.5 py-1 rounded-full md:hidden">
            {filteredData.length} total
          </span>
        </div>
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-64">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder={searchPlaceholder}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-9 w-full"
            />
          </div>
          {canAdd && onAdd && (
            <Button onClick={onAdd} className="bg-primary hover:bg-primary/90 w-full sm:w-auto justify-center shrink-0">
              <Plus className="mr-2 h-4 w-4" />
              Add New
            </Button>
          )}
        </div>
      </div>

      {/* Desktop Table View (md and up) */}
      <div className="hidden md:block overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/50">
              {columns.map((column) => (
                <TableHead key={String(column.key)} className="font-semibold text-foreground">
                  {column.label}
                </TableHead>
              ))}
              {showActions && <TableHead className="font-semibold text-foreground">Actions</TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredData.length === 0 ? (
              <TableRow>
                <TableCell colSpan={columns.length + (showActions ? 1 : 0)} className="text-center py-8 text-muted-foreground">
                  No data found
                </TableCell>
              </TableRow>
            ) : (
              filteredData.map((item, row) => (
                <TableRow key={item.id} className="hover:bg-muted/30">
                  {columns.map((column) => (
                    <TableCell key={`${item.id}-${String(column.key)}`}>
                      {column.render
                        ? column.render(item, row)
                        : String((item as Record<string, unknown>)[column.key as string] ?? '')}
                    </TableCell>
                  ))}
                  {showActions && (
                    <TableCell>
                      <div className="flex items-center gap-2">
                        {onView && (
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => onView(item)}
                            className="h-8 w-8 text-secondary hover:text-secondary hover:bg-secondary/10"
                          >
                            <Eye className="h-4 w-4" />
                          </Button>
                        )}
                        {canEdit && onEdit && (
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => onEdit(item)}
                            className="h-8 w-8 text-primary hover:text-primary hover:bg-primary/10"
                          >
                            <Edit className="h-4 w-4" />
                          </Button>
                        )}
                        {canDelete && onDelete && (
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => onDelete(item)}
                            className="h-8 w-8 text-destructive hover:text-destructive hover:bg-destructive/10"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  )}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      {/* Dedicated Mobile Card View (below md) */}
      <div className="block md:hidden p-4 space-y-3 bg-muted/10">
        {filteredData.length === 0 ? (
          <div className="text-center py-8 text-muted-foreground">
            No data found
          </div>
        ) : (
          filteredData.map((item, row) => (
            <div
              key={item.id}
              className="p-4 rounded-xl bg-card border border-border shadow-sm space-y-3"
            >
              {/* Primary Fields */}
              {columns.slice(0, 2).map((col, idx) => (
                <div key={String(col.key)} className={idx === 0 ? "font-bold text-base text-foreground" : "text-sm text-muted-foreground"}>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs uppercase tracking-wider text-muted-foreground/70 font-semibold">{col.label}</span>
                    <span className="min-w-0 [overflow-wrap:anywhere] text-foreground font-medium text-right">
                      {col.render ? col.render(item, row) : String((item as Record<string, unknown>)[col.key as string] ?? '')}
                    </span>
                  </div>
                </div>
              ))}

              {/* Secondary Fields */}
              {columns.length > 2 && (
                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-border/50 text-xs">
                  {columns.slice(2).map((col) => (
                    <div key={String(col.key)} className="space-y-0.5">
                      <span className="text-muted-foreground/70 font-medium block">{col.label}</span>
                      <span className="text-foreground font-semibold block truncate">
                        {col.render ? col.render(item, row) : String((item as Record<string, unknown>)[col.key as string] ?? '')}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {/* Action Buttons for Mobile */}
              {showActions && (
                <div className="flex items-center justify-end gap-2 pt-3 border-t border-border">
                  {onView && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => onView(item)}
                      className="h-9 px-3 text-xs gap-1.5 flex-1 justify-center"
                    >
                      <Eye className="h-3.5 w-3.5 text-secondary" />
                      View
                    </Button>
                  )}
                  {canEdit && onEdit && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => onEdit(item)}
                      className="h-9 px-3 text-xs gap-1.5 flex-1 justify-center text-primary border-primary/30 hover:bg-primary/10"
                    >
                      <Edit className="h-3.5 w-3.5" />
                      Edit
                    </Button>
                  )}
                  {canDelete && onDelete && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => onDelete(item)}
                      className="h-9 px-3 text-xs gap-1.5 flex-1 justify-center text-destructive border-destructive/30 hover:bg-destructive/10"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete
                    </Button>
                  )}
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
