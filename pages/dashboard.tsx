import { useState, useEffect } from 'react';
import Link from 'next/link';
import { supabase } from '../utils/supabaseClient';
import { getClassAccess } from '../utils/classAccess';
import { useRouter } from 'next/router';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import Navbar from '../components/Navbar';
import SchoolTools from '../components/SchoolTools';
import { useSchoolSession } from '../utils/schoolSession';
import Loader from '../components/Loader';
import {
  Plus,
  Edit,
  Trash2,
  Users,
  Calendar,
  ArrowRight,
  Layers,
  CalendarDays,
  LayoutGrid,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogFooter,
} from '../components/ui/dialog';
import { useToast } from '../hooks/use-toast';
import { motion, AnimatePresence } from 'framer-motion';
import Breadcrumbs from '../components/Breadcrumbs';
import PageHeader, { PAGE_CONTAINER, PAGE_SHELL } from '../components/PageHeader';
import { SurfaceCard } from '../components/SurfaceCard';

// --- HELPER: Handle Supabase 1000 Row Limit ---
const fetchWithPagination = async (query: any) => {
  let allData: any[] = [];
  let from = 0;
  let limit = 1000;
  let hasMore = true;

  while (hasMore) {
    const { data, error } = await query.range(from, from + limit - 1);
    if (error) throw error;

    if (data) {
      allData = [...allData, ...data];
      if (data.length < limit) hasMore = false;
      else from += limit;
    } else {
      hasMore = false;
    }
  }
  return allData;
};

interface Class {
  id: string;
  name: string;
  description: string;
  studentCount: number;
  totalClassDays: number;
  attendanceMarkedToday: boolean;
}

export default function Dashboard() {
  const [classes, setClasses] = useState<Class[]>([]);

  // Form States
  const [newClassName, setNewClassName] = useState('');
  const [newClassDescription, setNewClassDescription] = useState('');
  const [editingClass, setEditingClass] = useState<Class | null>(null);

  // UI States
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [deleteClassId, setDeleteClassId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const { access } = useSchoolSession();
  const userRole = access?.role;

  const router = useRouter();
  const { toast } = useToast();

  useEffect(() => {
    void fetchClasses();
  }, []);

  const canEditOrDelete = userRole === 'admin' || userRole === 'superadmin';

  const fetchClasses = async () => {
    setIsLoading(true);
    const today = new Date().toISOString().split('T')[0];

    try {
      const access = await getClassAccess();
      // 1. Fetch Classes - SORTED BY ID ASCENDING
      let classesQuery = supabase.from('classes').select('*').order('id', { ascending: true });
      if (access.role === 'teacher' && !access.classIds?.length) {
        setClasses([]);
        return;
      }
      if (access.role === 'teacher') classesQuery = classesQuery.in('id', access.classIds || []);
      const classesData = await fetchWithPagination(classesQuery);

      // 2. Fetch Today's Attendance
      const todaysAttendance = await fetchWithPagination(
        supabase.from('attendance').select('class_id, date').eq('date', today)
      );
      const todaysMap = new Set((todaysAttendance || []).map((a: any) => a.class_id));

      // 3. Process Details
      const classesWithDetails = await Promise.all(
        classesData.map(async (cls: any) => {
          // Count Students (Exact)
          const { count: studentCount } = await supabase
            .from('active_students')
            .select('*', { count: 'exact', head: true })
            .eq('class_id', cls.id);

          // Count Days
          const attendanceData = await fetchWithPagination(
            supabase.from('attendance').select('date').eq('class_id', cls.id)
          );
          const uniqueDates = new Set((attendanceData || []).map((r: any) => r.date));

          return {
            ...cls,
            studentCount: studentCount || 0,
            totalClassDays: uniqueDates.size,
            attendanceMarkedToday: todaysMap.has(cls.id),
          };
        })
      );

      setClasses(classesWithDetails);
    } catch (error: any) {
      console.error(error);
      toast({ variant: 'destructive', title: 'Error', description: 'Failed to load classes.' });
    } finally {
      setIsLoading(false);
    }
  };

  // --- ACTIONS (Create, Update, Delete) ---
  const createClass = async () => {
    // ADDED: Optional role check for creation too, if you want only admins to create
    if (!canEditOrDelete)
      return toast({
        variant: 'destructive',
        title: 'Unauthorized',
        description: 'Only admins can create classes.',
      });

    if (!newClassName.trim()) return;
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return toast({ variant: 'destructive', title: 'Login required' });

    const { data, error } = await supabase
      .from('classes')
      .insert([{ name: newClassName, description: newClassDescription }])
      .select();

    if (error) return toast({ variant: 'destructive', title: 'Error', description: error.message });

    setClasses(prev => [
      ...prev,
      { ...data![0], studentCount: 0, totalClassDays: 0, attendanceMarkedToday: false },
    ]);
    setNewClassName('');
    setNewClassDescription('');
    setIsCreateDialogOpen(false);
    toast({ title: 'Class created' });
  };

  const updateClass = async () => {
    // ADDED: Guard clause to prevent unauthorized execution
    if (!canEditOrDelete) return toast({ variant: 'destructive', title: 'Unauthorized' });

    if (!editingClass) return;
    const { error } = await supabase
      .from('classes')
      .update({ name: newClassName, description: newClassDescription })
      .eq('id', editingClass.id);
    if (error)
      return toast({ variant: 'destructive', title: 'Error', description: 'Update failed' });

    setClasses(
      classes.map(c =>
        c.id === editingClass.id
          ? { ...c, name: newClassName, description: newClassDescription }
          : c
      )
    );
    setEditingClass(null);
    setNewClassName('');
    setNewClassDescription('');
    setIsEditDialogOpen(false);
    toast({ title: 'Class updated' });
  };

  const deleteClass = async () => {
    // ADDED: Guard clause to prevent unauthorized execution
    if (!canEditOrDelete) return toast({ variant: 'destructive', title: 'Unauthorized' });

    if (!deleteClassId) return;
    const { error } = await supabase.from('classes').delete().eq('id', deleteClassId);
    if (error) toast({ variant: 'destructive', title: 'Error', description: 'Deletion failed' });
    else {
      setClasses(classes.filter(c => c.id !== deleteClassId));
      toast({ title: 'Class deleted' });
    }
    setDeleteClassId(null);
    setIsDeleteDialogOpen(false);
  };

  if (isLoading) return <Loader fullScreen />;

  return (
    <div className={`${PAGE_SHELL} font-sans`}>
      <Navbar />

      <main className={PAGE_CONTAINER}>
        {/* HEADER */}
        <PageHeader
          icon={Layers}
          title="Classes"
          breadcrumbs={[{ label: 'Dashboard' }]}
          actions={
            <>
              <Button asChild variant="outline">
                <Link href="/timetable">
                  <CalendarDays className="h-4 w-4" /> Open timetable
                </Link>
              </Button>

              {canEditOrDelete && (
                <Dialog open={isCreateDialogOpen} onOpenChange={setIsCreateDialogOpen}>
                  <DialogTrigger asChild>
                    <Button className="rounded-full px-5">
                      <Plus className="h-4 w-4" /> New Class
                    </Button>
                  </DialogTrigger>
                  <DialogContent>
                    <DialogHeader>
                      <DialogTitle>New Class</DialogTitle>
                    </DialogHeader>
                    <div className="space-y-4 py-4">
                      <Input
                        placeholder="Class Name (e.g., Grade 10A)"
                        value={newClassName}
                        onChange={e => setNewClassName(e.target.value)}
                      />
                      <Input
                        placeholder="Brief Description"
                        value={newClassDescription}
                        onChange={e => setNewClassDescription(e.target.value)}
                      />
                      <Button size="lg" className="w-full" onClick={createClass}>
                        Create Class
                      </Button>
                    </div>
                  </DialogContent>
                </Dialog>
              )}
            </>
          }
        />

        <section aria-label="School tools" className="space-y-4">
          <div className="flex items-center gap-2.5 border-b border-border/70 pb-3">
            <LayoutGrid className="h-5 w-5 text-brand" />
            <h2 className="text-xl font-extrabold tracking-tight text-foreground">
              School Tools
            </h2>
          </div>
          <SchoolTools exclude={['/dashboard', '/timetable']} />
        </section>

        {/* CLASS CARD GRID */}
        <motion.div layout className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
          <AnimatePresence mode="popLayout">
            {classes.map((cls, index) => (
              <motion.div
                key={cls.id}
                initial={{ opacity: 0, scale: 0.95, y: 20 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.9 }}
                transition={{ duration: 0.35, type: 'spring', bounce: 0.25, delay: index * 0.04 }}
              >
                <SurfaceCard
                  variant="interactive"
                  onClick={() => router.push(`/class/${cls.id}`)}
                  className="group relative flex h-full cursor-pointer flex-col justify-between p-5"
                >
                  {/* Top Section: Identity & Status */}
                  <div className="z-10 space-y-3">
                    <div className="flex items-start justify-between">
                      <span className="rounded-full border border-border/70 bg-muted px-3 py-1 text-[11px] font-bold tracking-wider tabular-nums text-muted-foreground">
                        #{cls.id}
                      </span>

                      <div
                        className={`relative flex h-2.5 w-2.5 items-center justify-center rounded-full ${
                          cls.attendanceMarkedToday ? 'bg-success' : 'bg-destructive'
                        }`}
                      >
                        <span
                          className={`absolute inset-0 animate-ping rounded-full opacity-60 ${
                            cls.attendanceMarkedToday ? 'bg-success' : 'bg-destructive'
                          }`}
                        />
                      </div>
                    </div>

                    <div>
                      <h3 className="text-xl font-extrabold tracking-tight text-foreground transition-colors group-hover:text-brand">
                        {cls.name}
                      </h3>
                      <p className="mt-0.5 line-clamp-1 text-sm font-medium text-muted-foreground">
                        {cls.description || 'No description provided.'}
                      </p>
                    </div>
                  </div>

                  {/* Middle Section: Stats Boxes */}
                  <div className="z-10 my-4 grid grid-cols-2 gap-3">
                    <div className="flex flex-col items-start justify-center rounded-xl border border-border/70 bg-muted/50 p-3.5 transition-colors group-hover:border-brand/25">
                      <Users className="mb-1.5 h-4 w-4 text-brand" />
                      <span className="text-2xl font-extrabold leading-none tabular-nums text-foreground">
                        {cls.studentCount}
                      </span>
                      <span className="mt-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                        Students
                      </span>
                    </div>

                    <div className="flex flex-col items-start justify-center rounded-xl border border-border/70 bg-muted/50 p-3.5 transition-colors group-hover:border-brand/25">
                      <Calendar className="mb-1.5 h-4 w-4 text-violet-500" />
                      <span className="text-2xl font-extrabold leading-none tabular-nums text-foreground">
                        {cls.totalClassDays}
                      </span>
                      <span className="mt-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                        Days
                      </span>
                    </div>
                  </div>

                  {/* Bottom Section: Actions */}
                  <div className="z-10 flex items-center justify-between border-t border-border/70 pt-3.5">
                    <div className="flex min-w-[80px] gap-1.5" onClick={e => e.stopPropagation()}>
                      {canEditOrDelete && (
                        <>
                          <Button
                            variant="outline"
                            size="icon"
                            className="h-8 w-8 rounded-full text-muted-foreground hover:border-brand/40 hover:bg-brand/10 hover:text-brand"
                            onClick={e => {
                              e.stopPropagation();
                              setEditingClass(cls);
                              setNewClassName(cls.name);
                              setNewClassDescription(cls.description);
                              setIsEditDialogOpen(true);
                            }}
                          >
                            <Edit className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            variant="outline"
                            size="icon"
                            className="h-8 w-8 rounded-full text-muted-foreground hover:border-destructive/40 hover:bg-destructive/10 hover:text-destructive"
                            onClick={e => {
                              e.stopPropagation();
                              setDeleteClassId(cls.id);
                              setIsDeleteDialogOpen(true);
                            }}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </>
                      )}
                    </div>

                    <div className="flex h-8 items-center gap-1.5 rounded-full border border-border/75 bg-muted/60 px-3.5 text-foreground transition-all group-hover:border-brand group-hover:bg-brand group-hover:text-brand-foreground">
                      <span className="text-xs font-bold uppercase tracking-wider">Enter</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </div>
                  </div>
                </SurfaceCard>
              </motion.div>
            ))}
          </AnimatePresence>
        </motion.div>
      </main>

      {/* EDIT MODAL */}
      <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Class</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <Input value={newClassName} onChange={e => setNewClassName(e.target.value)} />
            <Input
              value={newClassDescription}
              onChange={e => setNewClassDescription(e.target.value)}
            />
            <Button size="lg" className="w-full" onClick={updateClass}>
              Update Class
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* DELETE MODAL */}
      <Dialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Class</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Are you sure? This action is permanent and cannot be undone.
          </p>
          <DialogFooter className="mt-4 gap-2">
            <Button variant="outline" onClick={() => setIsDeleteDialogOpen(false)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={deleteClass}>
              Delete Permanently
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
