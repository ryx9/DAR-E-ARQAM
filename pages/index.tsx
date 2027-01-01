import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { supabase } from '../utils/supabaseClient';
import Navbar from '../components/Navbar';
import PageHeader, { PAGE_CONTAINER, PAGE_SHELL } from '../components/PageHeader';
import { SurfaceCard } from '../components/SurfaceCard';
import SchoolTools from '../components/SchoolTools';
import { useSchoolSession } from '../utils/schoolSession';
import { getClassAccess } from '../utils/classAccess';
import { motion, AnimatePresence } from 'framer-motion';

// UI Components
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogFooter,
} from '../components/ui/dialog';
import { useToast } from '../hooks/use-toast';

// Icons
import {
  User,
  ChevronRight,
  GraduationCap,
  Plus,
  Edit,
  Trash2,
  ArrowRight,
  Layers,
  Users,
  Calendar,
  Bot,
  Wand2,
  LayoutGrid,
} from 'lucide-react';

// ----- Helper: Pagination -----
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

// ----- Main Component -----
const DashboardHome = () => {
  const router = useRouter();
  // Page A State
  const { access } = useSchoolSession();
  const isLoggedIn = Boolean(access);
  const userName = access?.name?.trim();
  const userRole = access?.role;

  // Page B State (Class Logic)
  const [classes, setClasses] = useState<Class[]>([]);
  const [newClassName, setNewClassName] = useState('');
  const [newClassDescription, setNewClassDescription] = useState('');
  const [editingClass, setEditingClass] = useState<Class | null>(null);

  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [deleteClassId, setDeleteClassId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const { toast } = useToast();

  useEffect(() => {
    void fetchClasses();
  }, []);

  const fetchClasses = async () => {
    setIsLoading(true);
    const today = new Date().toISOString().split('T')[0];

    try {
      const access = await getClassAccess();
      // 1. Fetch Classes
      let classesQuery = supabase.from('classes').select('*').order('id', { ascending: true });
      if (access.role === 'teacher' && !access.classIds?.length) {
        setClasses([]);
        return;
      }
      if (access.role === 'teacher') classesQuery = classesQuery.in('id', access.classIds || []);
      const classesData = await fetchWithPagination(classesQuery);

      // 2. Fetch Today's Attendance
      let attendanceQuery = supabase.from('attendance').select('class_id, date').eq('date', today);
      if (access.role === 'teacher' && access.classIds?.length) {
        attendanceQuery = attendanceQuery.in('class_id', access.classIds || []);
      }
      const todaysAttendance =
        access.role === 'teacher' && !access.classIds?.length
          ? []
          : await fetchWithPagination(attendanceQuery);
      const todaysMap = new Set((todaysAttendance || []).map((a: any) => a.class_id));

      // 3. Process Details
      const classesWithDetails = await Promise.all(
        classesData.map(async (cls: any) => {
          const { count: studentCount } = await supabase
            .from('students')
            .select('*', { count: 'exact', head: true })
            .eq('class_id', cls.id);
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
    } finally {
      setIsLoading(false);
    }
  };

  // ----- CRUD Actions -----
  const createClass = async () => {
    if (userRole !== 'admin' && userRole !== 'superadmin') {
      return toast({
        variant: 'destructive',
        title: 'Unauthorized',
        description: 'Only admins can create classes.',
      });
    }
    if (!newClassName.trim()) return;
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
    if (userRole !== 'admin' && userRole !== 'superadmin') {
      return toast({ variant: 'destructive', title: 'Unauthorized' });
    }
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
    if (userRole !== 'admin' && userRole !== 'superadmin') {
      return toast({ variant: 'destructive', title: 'Unauthorized' });
    }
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

  // NEW: Helper boolean for permissions
  const canEditOrDelete = userRole === 'admin' || userRole === 'superadmin';

  return (
    <div className={`${PAGE_SHELL} font-sans`}>
      <Navbar />

      {/* --- MAIN CONTENT --- */}
      <main className={PAGE_CONTAINER}>
        <PageHeader
          icon={isLoggedIn ? User : GraduationCap}
          title={isLoggedIn ? `Welcome Back${userName ? `, ${userName}` : ''}` : 'Welcome to Portal'}
          breadcrumbs={[{ label: 'Portal' }]}
        />

        {/* 2. AI NOTICE BAR */}
        <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-xl shadow-indigo-500/20 p-1">
          <div className="absolute top-0 right-0 p-4 opacity-10">
            <Bot size={120} />
          </div>
          <div className="relative z-10 bg-white/10 backdrop-blur-sm rounded-xl px-4 py-3 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="bg-white/20 p-2 rounded-lg">
                <Wand2 className="w-5 h-5 text-yellow-300 animate-pulse" />
              </div>
              <div>
                <h3 className="font-bold text-sm md:text-base flex items-center gap-2">
                  AI Smart Notices
                  <span className="hidden sm:inline-block px-2 py-0.5 text-[10px] bg-white/20 rounded-full">
                    New
                  </span>
                </h3>
                <p className="text-[10px] md:text-xs text-indigo-100 max-w-[250px] md:max-w-none leading-tight">
                  Teachers now craft perfect updates using AI assistance. Check your inbox!
                </p>
              </div>
            </div>
            <Link href="/notice">
              <Button
                size="sm"
                className="h-8 bg-white text-indigo-700 hover:bg-indigo-50 border-0 font-bold text-xs rounded-full shadow-lg"
              >
                View
                <ChevronRight className="w-3 h-3 ml-1" />
              </Button>
            </Link>
          </div>
        </div>

        <section aria-label="School tools" className="space-y-4">
          <div className="flex items-center gap-2.5 border-b border-border/70 pb-3">
            <LayoutGrid className="h-5 w-5 text-brand" />
            <h2 className="text-xl font-extrabold tracking-tight text-foreground">
              School Tools
            </h2>
          </div>
          <SchoolTools />
        </section>

        {/* 4. Academic Classes */}
        <div>
          {/* Section Header */}
          <div className="mb-6 flex flex-col items-end justify-between gap-4 border-b border-border/70 pb-4 md:flex-row md:gap-6">
            <div className="space-y-1">
              <h2 className="flex items-center gap-2 text-base font-bold text-foreground md:text-lg">
                <Layers className="h-5 w-5 text-brand" />
                Academic Classes
              </h2>
            </div>

            {canEditOrDelete && (
              <Dialog open={isCreateDialogOpen} onOpenChange={setIsCreateDialogOpen}>
                <DialogTrigger asChild>
                  <Button size="sm" className="rounded-full px-4">
                    <Plus className="h-3.5 w-3.5" /> Add Class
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
                      placeholder="Description"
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
          </div>

          <motion.div
            layout
            className="grid grid-cols-2 gap-3 md:grid-cols-2 md:gap-5 lg:grid-cols-3"
          >
            <AnimatePresence mode="popLayout">
              {classes.map((cls, index) => (
                <motion.div
                  key={cls.id}
                  initial={{ opacity: 0, scale: 0.95, y: 20 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.9 }}
                  transition={{ duration: 0.3, delay: index * 0.05 }}
                >
                  <SurfaceCard
                    variant="interactive"
                    onClick={() => router.push(`/class/${cls.id}`)}
                    className="group relative flex h-full min-h-[148px] cursor-pointer flex-col justify-between p-4 md:p-5"
                  >
                    <div className="relative z-10 flex h-full flex-col">
                      <div className="mb-2 flex items-start justify-between gap-2">
                        <h3 className="line-clamp-1 text-sm font-bold text-foreground transition-colors group-hover:text-brand md:text-lg">
                          {cls.name}
                        </h3>
                        <div
                          className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                            cls.attendanceMarkedToday
                              ? 'bg-success shadow-[0_0_10px_hsl(var(--success)/0.55)]'
                              : 'bg-destructive shadow-[0_0_10px_hsl(var(--destructive)/0.55)]'
                          }`}
                        />
                      </div>

                      <p className="mb-4 line-clamp-2 text-xs font-medium text-muted-foreground md:text-sm">
                        {cls.description || 'No description.'}
                      </p>

                      <div className="mt-auto">
                        <div className="mb-3 flex flex-col gap-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground md:mb-4 md:flex-row md:items-center md:gap-4 md:text-xs">
                          <span className="flex items-center gap-1 tabular-nums">
                            <Users size={13} className="text-brand" /> {cls.studentCount}{' '}
                            <span className="hidden md:inline">Students</span>
                          </span>
                          <span className="flex items-center gap-1 tabular-nums">
                            <Calendar size={13} className="text-violet-500" /> {cls.totalClassDays}{' '}
                            <span className="hidden md:inline">Days</span>
                          </span>
                        </div>

                        <div className="flex items-center justify-between border-t border-border/70 pt-3">
                          <div className="flex gap-1" onClick={e => e.stopPropagation()}>
                            {canEditOrDelete && (
                              <>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-7 w-7 rounded-full text-muted-foreground hover:bg-brand/10 hover:text-brand md:h-8 md:w-8"
                                  onClick={() => {
                                    setEditingClass(cls);
                                    setNewClassName(cls.name);
                                    setNewClassDescription(cls.description);
                                    setIsEditDialogOpen(true);
                                  }}
                                >
                                  <Edit size={13} />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-7 w-7 rounded-full text-muted-foreground hover:bg-destructive/10 hover:text-destructive md:h-8 md:w-8"
                                  onClick={() => {
                                    setDeleteClassId(cls.id);
                                    setIsDeleteDialogOpen(true);
                                  }}
                                >
                                  <Trash2 size={13} />
                                </Button>
                              </>
                            )}
                          </div>
                          <div className="flex h-7 w-7 items-center justify-center rounded-full bg-muted text-muted-foreground transition-all group-hover:bg-brand group-hover:text-brand-foreground md:h-8 md:w-8">
                            <ArrowRight size={13} />
                          </div>
                        </div>
                      </div>
                    </div>
                  </SurfaceCard>
                </motion.div>
              ))}
            </AnimatePresence>
          </motion.div>
        </div>

        {/* Footer */}
        <footer className="mt-10 border-t border-border/70 py-6 text-center text-xs text-muted-foreground md:mt-16">
          <p>&copy; {new Date().getFullYear()} Dar-e-Arqam School System. All rights reserved.</p>
        </footer>
      </main>

      {/* --- MODALS --- */}

      {/* Edit Modal */}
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

      {/* Delete Modal */}
      <Dialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Class</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Are you sure? This action is permanent.
          </p>
          <DialogFooter className="mt-4 gap-2">
            <Button variant="outline" onClick={() => setIsDeleteDialogOpen(false)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={deleteClass}>
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default DashboardHome;
